// 회원사·근로자·급여내역 조회와 저장. 접근 범위는 Supabase 행 수준 보안이 정한다.

import { dbErrorText } from "./errors";
import type { EmployeeLite, LatestLine } from "./payroll/link";
import { sheetLines, type StoredSheet } from "./payroll/store";
import type { PayrollSheet } from "./payroll/types";
import { createClient } from "./supabase/client";

export interface Company {
  id: string;
  name: string;
  aliases: string[];
  biz_no: string;
  representative: string;
  phone: string;
  address: string;
  manager: string;
  pay_day: string;
  memo: string;
}
export interface Employee extends EmployeeLite {
  pay_type: string;
  department: string;
  position: string;
  memo: string;
}
export interface PayrollMetaRow {
  id: string;
  company_id: string;
  period: string;
  pay_type: string;
  version: number;
  verified: boolean;
  employee_count: number;
  file_name: string;
  created_at: string;
}
export interface Membership { org_name: string; role: "admin" | "member"; status: "active" | "pending"; needs_setup: boolean }
export interface Member { user_id: string; email: string; role: "admin" | "member"; status: "active" | "pending"; created_at: string }

type Res<T> = PromiseLike<{ data: T | null; error: { code?: string; message?: string } | null }>;
/** 오류면 한국어 안내로 바꿔 던진다 */
export async function must<T>(q: Res<T>, fail: string): Promise<T> {
  const { data, error } = await q;
  if (error) throw new Error(dbErrorText(error, fail));
  return data as T;
}
/** 1,000줄 제한을 넘는 목록도 끝까지 받는다 */
async function all<T>(page: (from: number, to: number) => Res<T[]>, fail: string): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; ; i += 1000) {
    const rows = await must(page(i, i + 999), fail);
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}
export const errText = (e: unknown) => (e instanceof Error ? e.message : "처리하지 못했습니다.");

const COMPANY = "id,name,aliases,biz_no,representative,phone,address,manager,pay_day,memo";
const EMPLOYEE = "id,name,rrn_masked,hire_date,leave_date,pay_type,department,position,memo";
const META = "id,company_id,period,pay_type,version,verified,employee_count,file_name,created_at";

export async function listCompanies(): Promise<Company[]> {
  const db = createClient();
  const rows = await all<Company>((a, b) => db.from("companies").select(COMPANY).is("deleted_at", null).order("id").range(a, b), "회원사 목록을 불러오지 못했습니다.");
  return rows.sort((a, b) => a.name.localeCompare(b.name, "ko"));
}
const dupName = (e: { code?: string } | null) => e?.code === "23505";
export async function addCompany(name: string): Promise<Company> {
  const { data, error } = await createClient().from("companies").insert({ name: name.trim() }).select(COMPANY).single();
  if (dupName(error)) throw new Error("이미 등록된 회원사입니다.");
  if (error) throw new Error(dbErrorText(error, "회원사를 추가하지 못했습니다."));
  return data as Company;
}
export async function updateCompany(id: string, patch: Partial<Omit<Company, "id">> & { deleted_at?: string | null }): Promise<void> {
  const { error } = await createClient().from("companies").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
  if (dupName(error)) throw new Error("같은 이름의 회원사가 이미 있습니다.");
  if (error) throw new Error(dbErrorText(error, "회원사 정보를 저장하지 못했습니다."));
}

export async function listEmployees(company: string): Promise<Employee[]> {
  const db = createClient();
  const rows = await all<Employee>((a, b) => db.from("employees").select(EMPLOYEE).eq("company_id", company).is("deleted_at", null).order("id").range(a, b), "근로자명부를 불러오지 못했습니다.");
  return rows.sort((a, b) => a.name.localeCompare(b.name, "ko"));
}
export const addEmployee = (company: string, name: string) =>
  must<Employee>(createClient().from("employees").insert({ company_id: company, name: name.trim() }).select(EMPLOYEE).single(), "근로자를 추가하지 못했습니다.");
export async function updateEmployee(id: string, patch: Partial<Omit<Employee, "id" | "rrn_masked">> & { deleted_at?: string | null }): Promise<void> {
  await must(createClient().from("employees").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id), "근로자 정보를 저장하지 못했습니다.");
}
export const setEmployeeRrn = (id: string, rrn: string) =>
  must<string>(createClient().rpc("set_employee_rrn", { p_employee: id, p_rrn: rrn }), "주민번호를 저장하지 못했습니다.");
export async function revealRrns(company: string, pin: string): Promise<Map<string, string>> {
  const rows = await must<{ employee_id: string; rrn: string }[]>(createClient().rpc("reveal_rrns", { p_company: company, p_pin: pin }), "주민번호를 불러오지 못했습니다.");
  return new Map(rows.map((r) => [r.employee_id, r.rrn]));
}

/** 회원사 하나(또는 한 해 전체)의 귀속연월·유형별 최신 급여내역 목록, 최근 달부터 */
export function listLatest(filter: { company?: string; year?: number }): Promise<PayrollMetaRow[]> {
  const db = createClient();
  return all<PayrollMetaRow>((a, b) => {
    let q = db.from("payroll_latest").select(META);
    if (filter.company) q = q.eq("company_id", filter.company);
    if (filter.year) q = q.gte("period", `${filter.year}-01`).lte("period", `${filter.year}-12`);
    return q.order("period", { ascending: false }).order("pay_type").order("id").range(a, b);
  }, "급여내역 목록을 불러오지 못했습니다.");
}
export const listVersions = (company: string, period: string, payType: string) =>
  must<PayrollMetaRow[]>(createClient().from("payroll_sheets").select(META).eq("company_id", company).eq("period", period).eq("pay_type", payType)
    .is("deleted_at", null).order("version", { ascending: false }), "버전 목록을 불러오지 못했습니다.");
export async function loadSheet(id: string): Promise<StoredSheet> {
  return (await must<{ data: StoredSheet }>(createClient().from("payroll_sheets").select("data").eq("id", id).single(), "급여내역을 불러오지 못했습니다.")).data;
}
/** 그 급여내역의 엑셀 행 번호 → 근로자 id */
export async function rowEmployees(payrollId: string): Promise<Map<number, string>> {
  const db = createClient();
  const rows = await all<{ row_no: number; employee_id: string | null }>((a, b) => db.from("payroll_lines").select("row_no,employee_id").eq("payroll_id", payrollId).order("row_no").range(a, b), "근로자 정보를 불러오지 못했습니다.");
  return new Map(rows.flatMap((r) => (r.employee_id ? [[r.row_no, r.employee_id]] : [])));
}
export async function updatePayroll(id: string, patch: { verified?: boolean; deleted_at?: string | null }): Promise<void> {
  await must(createClient().from("payroll_sheets").update(patch).eq("id", id), "급여내역 상태를 바꾸지 못했습니다.");
}
export function listLines(company: string): Promise<LatestLine[]> {
  const db = createClient();
  return all<LatestLine>((a, b) => db.from("payroll_latest_lines").select("id,employee_id,name,period,pay_type,gross,health,ltc,items").eq("company_id", company).order("id").range(a, b), "저장된 급여내역을 불러오지 못했습니다.");
}

export interface ExistingSheet { id: string; company_id: string; period: string; pay_type: string; version: number; employee_count: number; content_hash: string }
export async function listExisting(companies: string[], periods: string[]): Promise<ExistingSheet[]> {
  if (!companies.length || !periods.length) return [];
  const db = createClient();
  return all<ExistingSheet>((a, b) => db.from("payroll_sheets").select("id,company_id,period,pay_type,version,employee_count,content_hash")
    .in("company_id", companies).in("period", periods).is("deleted_at", null).order("id").range(a, b), "기존 급여내역을 확인하지 못했습니다.");
}
export interface SaveResult { payroll_id: string; saved_version: number; new_employees: number; duplicate: boolean }
export async function savePayroll(p: { company: string; period: string; payType: string; verified: boolean; sheet: PayrollSheet; stored: StoredSheet; hash: string }): Promise<SaveResult> {
  const meta = { ...p.stored.meta, period: p.period, payType: p.payType };
  const rows = await must<SaveResult[]>(createClient().rpc("save_payroll", {
    p_company: p.company, p_period: p.period, p_pay_type: p.payType, p_version: p.sheet.version, p_verified: p.verified,
    p_file_name: p.sheet.fileName, p_sheet_name: p.sheet.sheetName, p_hash: p.hash, p_data: { ...p.stored, meta }, p_lines: sheetLines(p.sheet),
  }), "급여내역을 저장하지 못했습니다.");
  return rows[0];
}

export const joinOrg = async (pin?: string) =>
  (await must<Membership[]>(createClient().rpc("join_org", { p_pin: pin ?? null }), "담당자 정보를 확인하지 못했습니다."))[0];
export const checkPin = (pin: string) => must<boolean>(createClient().rpc("check_rrn_pin", { p_pin: pin }), "비밀번호를 확인하지 못했습니다.");
export const listMembers = () =>
  must<Member[]>(createClient().from("org_members").select("user_id,email,role,status,created_at").order("created_at"), "담당자 목록을 불러오지 못했습니다.");
export async function updateMember(id: string, patch: Partial<Pick<Member, "role" | "status">>): Promise<void> {
  await must(createClient().from("org_members").update(patch).eq("user_id", id), "담당자 상태를 바꾸지 못했습니다.");
}
export async function removeMember(id: string): Promise<void> {
  await must(createClient().from("org_members").delete().eq("user_id", id), "담당자를 내보내지 못했습니다.");
}

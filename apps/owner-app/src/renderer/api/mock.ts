// Legacy import path retained for the un-routed audit template only.
// No simulated users, credentials, tokens, financial data or successful mutations.
import { apiRequest, type UserRole } from "@happy-casino/shared";
export interface AdminUser {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  wallet: { balance: number; currency: string } | null;
}
export type CreateAdminUser = Pick<AdminUser, "username" | "email" | "role"> & {
  password: string;
};
export interface AuditLog {
  id: string;
  adminName: string;
  action: string;
  target: string;
  date: string;
}
export const adminApi = {
  getUsers: () => apiRequest<AdminUser[]>("/admin/users"),
  createUser: (input: CreateAdminUser) =>
    apiRequest<AdminUser>("/admin/users", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  toggleUserStatus: (id: string, isActive: boolean) =>
    apiRequest<AdminUser>(
      "/admin/users/" + encodeURIComponent(id) + "/status",
      { method: "PATCH", body: JSON.stringify({ isActive }) },
    ),
  // This template is not routed or claimed as a delivered audit feature. A missing
  // endpoint remains an explicit HTTP error, never invented audit records.
  getLogs: () => apiRequest<AuditLog[]>("/admin/audit"),
};

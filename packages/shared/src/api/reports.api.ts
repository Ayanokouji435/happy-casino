import { ApiError, apiFetch, apiRequest, getAuthToken } from "./client";

export interface RevenueMetrics {
  settledBets: number;
  staked: number;
  payouts: number;
  gameNet: number;
  drinks: number;
  operatingNet: number;
  deposits: number;
  withdrawals: number;
}
export interface RevenueReportData {
  from: string;
  toExclusive: string;
  cutoff: string;
  unit: "demoCredits";
  walletBalance: number;
  totals: RevenueMetrics;
  daily: (RevenueMetrics & { date: string })[];
  games: (RevenueMetrics & { id: string; name: string })[];
  undated: RevenueMetrics;
}
const query = (from: string, to: string) =>
  new URLSearchParams({ from, to }).toString();
export const reportsApi = {
  getRevenue: (from: string, to: string) =>
    apiRequest<RevenueReportData>("/reports/revenue?" + query(from, to)),
  async downloadRevenue(from: string, to: string): Promise<Blob> {
    const token = getAuthToken();
    const response = await apiFetch(
      "/reports/revenue.xlsx?" + query(from, to),
      { headers: token ? { Authorization: "Bearer " + token } : {} },
    );
    if (!response.ok) {
      let body: any = null;
      try {
        body = await response.json();
      } catch {
        /* No fake workbook on a non-JSON network/proxy error. */
      }
      throw new ApiError(
        response.status,
        body?.message || response.statusText || "No se pudo exportar",
        body,
      );
    }
    if (
      !response.headers
        .get("content-type")
        ?.includes(
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
    )
      throw new Error("El servidor no devolvió un archivo XLSX");
    return response.blob();
  },
};

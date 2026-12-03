import { apiRequest } from "./client";

export interface PhysicalRound {
  id: string;
  tableId: string;
  dealerId: string;
  startedAt: string;
  endedAt: string | null;
  durationMs: number | null;
  version: number;
  endedById: string | null;
  finishReason: string | null;
}
export interface TableWithDealer {
  id: string;
  number: number;
  isOccupied: boolean;
  // Public authenticated table pickers omit all staff information.
  dealerId?: string | null;
  dealer?: { id: string; username: string } | null;
  activeRound?: PhysicalRound | null;
}
export type StaffCommand =
  | {
      kind: "assign";
      tableId: string;
      dealerId: string | null;
      requestId: string;
    }
  | { kind: "start"; tableId: string; requestId: string }
  | {
      kind: "finish";
      tableId: string;
      roundId: string;
      version: number;
      requestId: string;
    }
  | {
      kind: "recover";
      tableId: string;
      roundId: string;
      reason: string;
      requestId: string;
    };
const tablePath = (tableId: string) => "/tables/" + encodeURIComponent(tableId);
export const tablesApi = {
  getTables: () => apiRequest<TableWithDealer[]>("/tables"),
  getDealers: () =>
    apiRequest<{ id: string; username: string }[]>("/tables/dealers"),
  assignDealer: (tableId: string, dealerId: string | null, requestId: string) =>
    apiRequest<TableWithDealer>(tablePath(tableId) + "/assign", {
      method: "PATCH",
      body: JSON.stringify({ dealerId, requestId }),
    }),
  startRound: (tableId: string, input: { requestId: string }) =>
    apiRequest<PhysicalRound>(tablePath(tableId) + "/rounds/start", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  finishRound: (
    tableId: string,
    roundId: string,
    input: { requestId: string; version: number },
  ) =>
    apiRequest<PhysicalRound>(
      tablePath(tableId) + "/rounds/" + encodeURIComponent(roundId) + "/finish",
      { method: "POST", body: JSON.stringify(input) },
    ),
  recoverRound: (
    tableId: string,
    roundId: string,
    input: { requestId: string; reason: string },
  ) =>
    apiRequest<PhysicalRound>(
      tablePath(tableId) +
        "/rounds/" +
        encodeURIComponent(roundId) +
        "/recover",
      { method: "POST", body: JSON.stringify(input) },
    ),
  getRounds: (tableId: string) =>
    apiRequest<PhysicalRound[]>(tablePath(tableId) + "/rounds"),
  getRound: (tableId: string, roundId: string) =>
    apiRequest<PhysicalRound>(
      tablePath(tableId) + "/rounds/" + encodeURIComponent(roundId),
    ),
};

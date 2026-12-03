import { useRef } from "react";
import { RevenuePanel } from "@happy-casino/ui";
import { reportsApi } from "@happy-casino/shared";
import {
  captureSession,
  isCurrentSession,
  useAuthStore,
} from "../../../store/auth.store";
function RevenueSession() {
  const session = useRef(captureSession()).current;
  return (
    <RevenuePanel
      load={reportsApi.getRevenue}
      download={reportsApi.downloadRevenue}
      isCurrent={() => isCurrentSession(session)}
    />
  );
}
export function Revenue() {
  const user = useAuthStore((state) => state.user),
    generation = useAuthStore((state) => state.sessionGeneration);
  if (!user || !["ADMIN", "MANAGER", "ACCOUNTANT"].includes(user.role))
    return <p role="alert">No tienes permiso para consultar contabilidad.</p>;
  return <RevenueSession key={`${generation}:${user.id}`} />;
}

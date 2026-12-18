import { useQuery } from "@tanstack/react-query";
import { authApi, teamApi } from "@/lib/api";

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: authApi.me }).data;
}

// quem atende no estudio. Pra profissional vem vazio: ela so trabalha com a propria agenda
export function useProfessionals() {
  const me = useMe();
  const { data = [] } = useQuery({
    queryKey: ["team"],
    queryFn: teamApi.list,
    enabled: !!me && me.role !== "profissional",
  });
  const attending = data.filter((m) => m.active && m.role !== "recepcao");
  return { professionals: attending, hasTeam: attending.length > 1 };
}

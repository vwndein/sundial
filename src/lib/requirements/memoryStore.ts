// In-memory RequirementStore for tests.
import type { RequirementStore, StoredSet } from "./getRequirements";

export class MemoryRequirementStore implements RequirementStore {
  sets = new Map<string, StoredSet>();
  programs = new Map<string, { campus: string; slug: string; college: string | null; title?: string | null }>();

  async getSet(plan: string, year: number) {
    return this.sets.get(`${plan}-${year}`) ?? null;
  }
  async putSet(s: StoredSet) {
    this.sets.set(`${s.plan}-${s.catalogYear}`, s);
  }
  async getProgram(plan: string) {
    return this.programs.get(plan) ?? null;
  }
  async setProgramInfo(plan: string, info: { college: string; title: string | null }) {
    const p = this.programs.get(plan);
    if (p) this.programs.set(plan, { ...p, college: info.college, title: info.title });
  }
}

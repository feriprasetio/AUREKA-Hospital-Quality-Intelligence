type NavigationChild = { id: string; label: string; children?: NavigationChild[] }
export type NavigationSearchResult = {
  key: string
  moduleId: string
  childId?: string
  label: string
  context: string
}

const normalize = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('id-ID').trim()

/** Search only the already-authorized navigation supplied by the caller. */
export function searchWorkspaceNavigation(
  modules: ReadonlyArray<readonly [string, string]>,
  children: Record<string, NavigationChild[]>,
  query: string,
): NavigationSearchResult[] {
  const terms = normalize(query).split(/\s+/).filter(Boolean)
  if (!terms.length) return []
  const results: NavigationSearchResult[] = []
  const matches = (text: string) => terms.every((term) => normalize(text).includes(term))
  for (const [moduleId, label] of modules) {
    if (matches(label)) results.push({ key: moduleId, moduleId, label, context: 'Area kerja' })
    const visit = (items: NavigationChild[], context: string) => {
      for (const child of items) {
        if (matches(`${context} ${child.label}`)) {
          results.push({ key: `${moduleId}/${child.id}`, moduleId, childId: child.id, label: child.label, context })
        }
        if (child.children) visit(child.children, `${context} · ${child.label}`)
      }
    }
    visit(children[moduleId] ?? [], label)
  }
  return results
}


// Match the vocabulary visible in the sidebar, including familiar RS abbreviations.
const CATEGORY_ALIASES: Record<string, string> = {
  quality_patient_safety: 'PMKP',
  clinical_performance: 'Kinerja Klinis',
  hospital_management: 'Manajemen RS',
  education_training: 'Diklat',
  director_supervisory_board: 'Direktur Dewas',
}
const DESTINATION_ALIASES: Record<string, string> = {
  human_resources: 'SDM',
  quality_development: 'SPM',
  in_house_training: 'IHT',
  clinical_pathway: 'CP',
  clinical_audit_death: 'AKK',
  patient_safety: 'IKP',
  recommendations: 'RTL',
}

type SearchableGroup = { id: string; label: string; items: readonly { id: string; label: string; status?: string }[] }

/** Never add destinations: this indexes only the authorized, already-visible registry. */
export function searchVisibleDestinations<G extends SearchableGroup>(groups: readonly G[], query: string): { group: G; item: G['items'][number] }[] {
  const terms = normalize(query).split(/\s+/).filter(Boolean)
  return groups.flatMap(group => group.items
    .filter(item => item.status !== 'planned' && terms.every(term =>
      normalize([group.label, CATEGORY_ALIASES[group.id] ?? '', item.label, DESTINATION_ALIASES[item.id] ?? ''].join(' ')).includes(term)))
    .map(item => ({ group, item: item as G['items'][number] })))
}

/** Do not mark a disabled or unrelated destination as the current page. */
export function currentNavigationId(items: readonly { id: string; disabled?: boolean }[], activeId: string): string | undefined {
  return items.find(item => item.id === activeId && !item.disabled)?.id
}

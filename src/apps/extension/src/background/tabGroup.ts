// The "OpenChrome" tab group holds the agent's working tabs, one per window.
const GROUP_TITLE = 'OpenChrome'
const STORAGE_KEY = 'agentGroups'

type GroupMap = Record<string, number> // windowId -> groupId

async function loadGroups(): Promise<GroupMap> {
  const data = await chrome.storage.session.get(STORAGE_KEY)
  return (data[STORAGE_KEY] as GroupMap | undefined) ?? {}
}

async function saveGroups(groups: GroupMap): Promise<void> {
  await chrome.storage.session.set({ [STORAGE_KEY]: groups })
}

async function groupExists(groupId: number): Promise<boolean> {
  try {
    await chrome.tabGroups.get(groupId)
    return true
  } catch {
    return false
  }
}

/** Returns the agent group ID for a window, if one exists. */
export async function findAgentGroup(windowId: number): Promise<number | undefined> {
  const groups = await loadGroups()
  const known = groups[String(windowId)]
  if (known !== undefined && (await groupExists(known))) return known
  const matches = await chrome.tabGroups.query({ windowId, title: GROUP_TITLE })
  const busy = await chrome.tabGroups.query({ windowId })
  const found = matches[0] ?? busy.find((g) => g.title?.startsWith(GROUP_TITLE))
  if (found) {
    groups[String(windowId)] = found.id
    await saveGroups(groups)
    return found.id
  }
  return undefined
}

/** Adds a tab to the agent group of its window, creating the group if needed. */
export async function addToAgentGroup(tab: chrome.tabs.Tab): Promise<number> {
  if (tab.id === undefined) throw new Error('tab has no id')
  const existing = await findAgentGroup(tab.windowId)
  const groupId = await chrome.tabs.group({ tabIds: [tab.id], ...(existing !== undefined ? { groupId: existing } : { createProperties: { windowId: tab.windowId } }) })
  if (existing === undefined) {
    await chrome.tabGroups.update(groupId, { title: GROUP_TITLE, color: 'orange', collapsed: false })
    const groups = await loadGroups()
    groups[String(tab.windowId)] = groupId
    await saveGroups(groups)
  }
  return groupId
}

/** Shows activity on the group title while the agent works. */
export async function setGroupActivity(windowId: number, state: 'working' | 'done' | 'idle'): Promise<void> {
  const groupId = await findAgentGroup(windowId)
  if (groupId === undefined) return
  const title = state === 'working' ? `${GROUP_TITLE} ⋯` : state === 'done' ? `${GROUP_TITLE} ✓` : GROUP_TITLE
  try {
    await chrome.tabGroups.update(groupId, { title })
  } catch {
    // Group closed meanwhile.
  }
}

export async function agentGroupIds(): Promise<Set<number>> {
  const groups = await loadGroups()
  const ids = new Set<number>()
  for (const id of Object.values(groups)) if (await groupExists(id)) ids.add(id)
  for (const g of await chrome.tabGroups.query({})) if (g.title?.startsWith(GROUP_TITLE)) ids.add(g.id)
  return ids
}

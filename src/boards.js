// Rows for the in-world leaderboard boards: the server's top saved players (net.leaderboard,
// backend leaderboard.ts) with this player's live score merged in. This player is always shown.

export const BOARD_ROWS = 8 // what a board fits (props.js buildBoard)

// top: the server's [{ name, value }], best first. rank: this player's place on that board, null
// when the server has none (guest, no score yet, offline). myName: the name the server knows this
// player by. me: { name, value } as shown here and now.
// Returns [{ name, value, rank, me }]; rank null = unranked.
export function boardRows(top, rank, myName, me) {
  const others = top.map((r) => ({ name: r.name, value: r.value }))
  // A ranked player may already be in the list with an older score: take that row out. Names are
  // not unique, so take the namesake closest to the rank.
  let listed = -1
  if (rank) {
    others.forEach((r, i) => {
      if (r.name === myName && (listed < 0 || Math.abs(i - rank + 1) < Math.abs(listed - rank + 1))) listed = i
    })
    if (listed >= 0) others.splice(listed, 1)
  }
  let at = others.findIndex((r) => me.value >= r.value)
  if (at < 0) at = others.length
  // Below everyone listed, the list says nothing about the place: only the server's rank does.
  const below = at === others.length && others.length > 0
  const mine = { name: me.name, value: me.value, me: true, rank: below && listed < 0 ? rank : at + 1 }
  const rows = others.map((r, i) => ({ ...r, me: false, rank: i < at ? i + 1 : i + 2 }))
  rows.splice(at, 0, mine)
  if (at < BOARD_ROWS) return rows.slice(0, BOARD_ROWS)
  return [...rows.slice(0, BOARD_ROWS - 1), mine]
}

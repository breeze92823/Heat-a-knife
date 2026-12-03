// Shared beats of the intro (seconds from its start). score.js schedules sound
// on them; cutscene.js stages the shots on them.
export const BEATS = {
  dinks: [0.82, 2.12, 3.22], // the player's knife bounces off the steel
  fallStart: 4.35,
  land: 5.25,
  hero: 7.4, // giant now beside the block, low hero angle
  power: 9.6, // sword to the sky, the counter runs
  counterStart: 10.0,
  counterMax: 12.0,
  slashShot: 12.6,
  slash: 13.25, // blade meets steel
  speech: 15.6,
  crouch: 21.0,
  launch: 21.45,
  resolve: 23.4,
  turn: 25.0,
  handoff: 26.4, // camera starts blending back to the chase cam
  end: 27.4,
}

// Subtitles: typed at `rate` characters/s from `at`.
export const LINES = [
  { text: 'Heat your knife up...', at: 15.95, rate: 16 },
  { text: 'to be strong like me.', at: 17.75, rate: 14 },
]

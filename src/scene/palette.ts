/** Every colour in the 3D scene. The matching interface colours are at the top of styles.css. */
export const palette = {
  deep: '#0d4557', sea: '#1d7a86', shallow: '#57b8b4', foam: '#f1fbf6',
  /** Ground by tile height, lowest first. */
  ground: ['#a8875a', '#ecd08d', '#8db85c', '#b4bdc0'],
  earth: ['#7a6045', '#a98a5c', '#7d6a4c', '#7b858b'],
  pine: '#2f6b4f', pineLight: '#43875a', trunk: '#6b4a34', rock: '#87929a', rockLight: '#a3adb3',
  timber: '#9a6a3f', timberDark: '#6e482c', thatch: '#d99a3b',
  wall: '#fbf6ea', band: '#c8384a', iron: '#29404a', lamp: '#ffc94d',
  raider: '#c8384a', raiderDark: '#8d2436', skin: '#eac09a', steel: '#c9d3d6',
  swimmer: '#4b3b8f', swimmerDark: '#2f2560',
  valid: '#ffffff', warning: '#1b6fa8',
} as const;

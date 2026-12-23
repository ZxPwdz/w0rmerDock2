import { useSyncExternalStore } from 'react';
import type { Room } from './geometry';

let room: Room = { width: innerWidth, height: innerHeight };

/** The size of the dock's window. */
export function currentRoom(): Room {
  if (room.width !== innerWidth || room.height !== innerHeight) room = { width: innerWidth, height: innerHeight };
  return room;
}

const subscribe = (listener: () => void) => {
  addEventListener('resize', listener);
  return () => removeEventListener('resize', listener);
};

export const useRoom = () => useSyncExternalStore(subscribe, currentRoom);

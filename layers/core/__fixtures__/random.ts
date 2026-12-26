/** A repeatable source of numbers from 0 to `n - 1` that starts at `seed`. */
export function random(seed: number): (n: number) => number {
  let state = seed;
  return (n) => {
    state = (state * 48271) % 2147483647;
    return state % n;
  };
}

import { initials } from "./hireUtils";

/** A student's picture, or their initials when they have none. */
export function Avatar({ name, src, size = 52 }: { name: string; src?: string | null; size?: number }) {
  return src
    ? <img className="hx-avatar" src={src} alt="" width={size} height={size} style={{ width: size, height: size }} />
    : <span className="hx-avatar hx-avatar-initials" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden="true">{initials(name)}</span>;
}

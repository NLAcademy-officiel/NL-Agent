/* Logo NL Agent (bleu, fond transparent). */
export function Logo({
  size = 40,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo-nl-agent.png"
      alt="NL Agent"
      width={size}
      height={size}
      className={className}
      draggable={false}
    />
  );
}

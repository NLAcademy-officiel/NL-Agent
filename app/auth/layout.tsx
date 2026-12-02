import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-ink px-6 py-16">
      <Link href="/" className="mb-10 flex flex-col items-center gap-3 text-base font-semibold text-white">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-500 text-base font-bold text-white">
          NL
        </span>
        NL Agent
      </Link>
      <div className="w-full max-w-[22rem]">{children}</div>
    </div>
  );
}

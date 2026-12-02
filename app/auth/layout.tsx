import Link from "next/link";

import { Logo } from "@/components/chat/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-ink px-6 py-16">
      <Link href="/" className="mb-10 flex flex-col items-center gap-3 text-base font-semibold text-white">
        <Logo size={88} className="h-[88px] w-[88px]" />
        NL Agent
      </Link>
      <div className="w-full max-w-[22rem]">{children}</div>
    </div>
  );
}

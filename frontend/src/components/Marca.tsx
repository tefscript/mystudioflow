import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

export function Marca({ className }: Readonly<{ className?: string }>) {
  return (
    <Link to="/" className={cn("inline-flex items-center gap-3", className)}>
      <img src="/logo.svg" alt="" className="size-10" />
      <span className="font-serif text-2xl font-semibold">MyStudioFlow</span>
    </Link>
  );
}

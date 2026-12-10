"use client";
import { useFormStatus } from "react-dom";
import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export function SubmitButton({ children, className, pendingText = "Menyimpan..." }: { children: React.ReactNode; className?: string; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} className={className}>
      {pending && <Loader2Icon className="animate-spin" />}
      {pending ? pendingText : children}
    </Button>
  );
}

export function FieldError({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return <p className="text-xs text-destructive">{errors[0]}</p>;
}

type FieldProps = React.ComponentProps<typeof Input> & { label: string; name: string; errors?: string[]; hint?: string };

export function TextField({ label, name, errors, hint, className, ...props }: FieldProps) {
  const id = `f-${name}`;
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={name} aria-invalid={errors?.length ? true : undefined} aria-describedby={errors?.length ? `${id}-err` : undefined} {...props} />
      {hint && !errors?.length && <p className="text-xs text-muted-foreground">{hint}</p>}
      <div id={`${id}-err`}>
        <FieldError errors={errors} />
      </div>
    </div>
  );
}

export { selectClass, textareaClass } from "./form-classes";

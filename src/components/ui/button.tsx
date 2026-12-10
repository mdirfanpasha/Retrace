import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087578] focus-visible:ring-offset-2 focus-visible:ring-offset-[#DDEFEA] disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-[#0F7B7D] text-white hover:bg-[#087578] shadow-sm shadow-[#168B8D]/25",
        secondary:
          "bg-white/85 text-[#213D37] border border-white/90 hover:bg-white shadow-sm shadow-[#213D37]/5",
        violet:
          "bg-[#6D5BD0] text-white hover:bg-[#5B48C0] shadow-sm shadow-[#6D5BD0]/20",
        outline:
          "border border-[#168B8D]/30 bg-white/50 text-[#087578] hover:bg-[#D4EEEA]/70 hover:border-[#168B8D]/50",
        ghost: "text-[#4D655F] hover:bg-[#D4EEEA]/60 hover:text-[#213D37]",
        danger:
          "bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100",
        success:
          "bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-8.5 rounded-lg px-3.5 text-xs",
        lg: "h-11 rounded-xl px-6 text-sm",
        icon: "h-9 w-9 rounded-xl",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export function PrimaryButton(props: ButtonProps) {
  return <Button variant="default" {...props} />;
}

export function SecondaryButton(props: ButtonProps) {
  return <Button variant="secondary" {...props} />;
}

export { buttonVariants };

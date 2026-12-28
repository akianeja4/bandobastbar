import { createFileRoute } from "@tanstack/react-router";
import { PasswordReset } from "@/components/pos/password-reset";

export const Route = createFileRoute("/reset-password")({
  head: () => ({ meta: [
    { title: "Reset password · Bandobast POS" },
    { name: "description", content: "Securely reset your Bandobast staff account password." },
    { property: "og:title", content: "Reset password · Bandobast POS" },
    { property: "og:description", content: "Secure staff account password recovery." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: PasswordReset,
});
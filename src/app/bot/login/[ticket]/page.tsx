import type { Metadata } from "next";
import { getWebLoginTicketStatus } from "@/lib/bot-web-login";
import { BotWebLoginClient } from "@/components/BotWebLoginClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "自动登录 · 今天吃什么",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default async function BotWebLoginPage({
  params,
}: {
  params: Promise<{ ticket: string }>;
}) {
  const { ticket } = await params;
  // GET 仅检查状态，绝不消耗票据（防止 QQ 聊天链接预览提前消费）
  const initialStatus = getWebLoginTicketStatus(ticket);

  return <BotWebLoginClient ticket={ticket} initialStatus={initialStatus} />;
}

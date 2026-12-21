import type { PoolClient } from "pg";
import { dispatchNotificationEmails } from "@/utils/email";

export interface WorkflowMessage {
  target: "user" | "admins";
  userId?: string;
  title: string;
  body: string;
  link: string;
  orderNumber?: string;
  amount?: string | number;
}

export async function persistMessages(client: Pick<PoolClient,"query">, messages: WorkflowMessage[]) {
  for (const n of messages) {
    if (n.target === "admins") await client.query(`INSERT INTO public.notifications(user_id,title,body,link) SELECT id,$1,$2,$3 FROM public.profiles WHERE role='admin' AND is_active`,[n.title,n.body,n.link]);
    else await client.query(`INSERT INTO public.notifications(user_id,title,body,link) VALUES($1,$2,$3,$4)`,[n.userId,n.title,n.body,n.link]);
  }
  await dispatchNotificationEmails(messages).catch((err) => {
    console.error("Email dispatch error:", err);
  });
}

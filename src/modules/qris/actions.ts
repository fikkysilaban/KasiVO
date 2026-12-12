"use server";
import { revalidatePath } from "next/cache";
import { toActionError, type ActionState } from "@/lib/action";
import { requirePermission } from "@/lib/session";
import { connectGatewaySchema, createQrisSchema } from "./schemas";
import { cancelQrisPayment, connectGateway, createQrisPayment, disconnectGateway, refreshQrisPayment, type QrisPaymentView } from "./service";

export async function connectGatewayAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const ctx = await requirePermission("settings.manage");
    await connectGateway(ctx, connectGatewaySchema.parse(Object.fromEntries(formData)));
    revalidatePath("/", "layout");
    return { ok: true, message: "Gateway QRIS tersambung" };
  } catch (err) {
    return toActionError(err);
  }
}

export async function disconnectGatewayAction(): Promise<ActionState> {
  try {
    const ctx = await requirePermission("settings.manage");
    await disconnectGateway(ctx);
    revalidatePath("/", "layout");
    return { ok: true, message: "Gateway QRIS diputus. Kasir memakai QRIS manual." };
  } catch (err) {
    return toActionError(err);
  }
}

type QrisResult = (ActionState & { payment?: QrisPaymentView }) | null;

export async function createQrisAction(amount: number): Promise<QrisResult> {
  try {
    const ctx = await requirePermission("pos.sale.create");
    const input = createQrisSchema.parse({ amount });
    return { ok: true, payment: await createQrisPayment(ctx, input.amount) };
  } catch (err) {
    return toActionError(err);
  }
}

export async function refreshQrisAction(id: string): Promise<QrisResult> {
  try {
    const ctx = await requirePermission("pos.sale.create");
    return { ok: true, payment: await refreshQrisPayment(ctx, id) };
  } catch (err) {
    return toActionError(err);
  }
}

export async function cancelQrisAction(id: string): Promise<ActionState> {
  try {
    const ctx = await requirePermission("pos.sale.create");
    await cancelQrisPayment(ctx, id);
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type FloorAdminActionState = {
  error?: string;
  success?: string;
};

const qrCheckpointSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^[A-Z0-9_-]{3,48}$/,
      "QR code must be 3–48 characters using letters, numbers, underscores, or hyphens.",
    ),
  nodeId: z.string().uuid("Select a valid map node for this QR checkpoint."),
  label: z
    .string()
    .trim()
    .max(120, "Label must be 120 characters or fewer.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

const deleteQrSchema = z.object({
  checkpointId: z.string().uuid("Invalid QR checkpoint ID."),
});

const nodeLandmarkSchema = z.object({
  nodeId: z.string().uuid("Invalid map node ID."),
  landmarkLabel: z
    .string()
    .trim()
    .max(120, "Landmark label must be 120 characters or fewer.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

const roomBindingSchema = z.object({
  roomId: z.string().uuid("Invalid room ID."),
  svgElementId: z
    .string()
    .trim()
    .max(80, "SVG element ID must be 80 characters or fewer.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  graphNodeId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine(
      (v) => v === null || z.string().uuid().safeParse(v).success,
      "Graph node ID must be a valid node.",
    ),
});

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function revalidateNavigationPaths() {
  revalidatePath("/admin");
  revalidatePath("/admin/floors");
  revalidatePath("/navigate");
}

export async function upsertQrCheckpoint(
  _previousState: FloorAdminActionState,
  formData: FormData,
): Promise<FloorAdminActionState> {
  await requireAdmin("/admin/floors");

  const parsed = qrCheckpointSchema.safeParse({
    code: field(formData, "code"),
    nodeId: field(formData, "nodeId"),
    label: field(formData, "label"),
  });

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message;
    return { error: firstIssue ?? "Please check the QR checkpoint details." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("qr_checkpoints").upsert(
    {
      code: parsed.data.code,
      node_id: parsed.data.nodeId,
      label: parsed.data.label,
    },
    { onConflict: "code" },
  );

  if (error) {
    return {
      error: "Unable to save QR checkpoint. Verify the selected node exists.",
    };
  }

  revalidateNavigationPaths();
  return { success: `Saved QR checkpoint ${parsed.data.code}.` };
}

export async function deleteQrCheckpoint(
  _previousState: FloorAdminActionState,
  formData: FormData,
): Promise<FloorAdminActionState> {
  await requireAdmin("/admin/floors");

  const parsed = deleteQrSchema.safeParse({
    checkpointId: field(formData, "checkpointId"),
  });

  if (!parsed.success) {
    return { error: "Invalid QR checkpoint selected." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("qr_checkpoints")
    .delete()
    .eq("id", parsed.data.checkpointId);

  if (error) {
    return { error: "Unable to remove QR checkpoint right now." };
  }

  revalidateNavigationPaths();
  return { success: "QR checkpoint removed." };
}

export async function updateNodeLandmark(
  _previousState: FloorAdminActionState,
  formData: FormData,
): Promise<FloorAdminActionState> {
  await requireAdmin("/admin/floors");

  const parsed = nodeLandmarkSchema.safeParse({
    nodeId: field(formData, "nodeId"),
    landmarkLabel: field(formData, "landmarkLabel"),
  });

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? "Invalid landmark label supplied.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("map_nodes")
    .update({ landmark_label: parsed.data.landmarkLabel })
    .eq("id", parsed.data.nodeId);

  if (error) {
    return { error: "Unable to update node landmark label." };
  }

  revalidateNavigationPaths();
  return { success: "Node landmark label updated." };
}

export async function updateRoomMapBinding(
  _previousState: FloorAdminActionState,
  formData: FormData,
): Promise<FloorAdminActionState> {
  await requireAdmin("/admin/floors");

  const parsed = roomBindingSchema.safeParse({
    roomId: field(formData, "roomId"),
    svgElementId: field(formData, "svgElementId"),
    graphNodeId: field(formData, "graphNodeId"),
  });

  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? "Invalid room map binding fields.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("rooms")
    .update({
      svg_element_id: parsed.data.svgElementId,
      graph_node_id: parsed.data.graphNodeId,
    })
    .eq("id", parsed.data.roomId);

  if (error) {
    return { error: "Unable to update room map binding right now." };
  }

  revalidateNavigationPaths();
  return { success: "Room SVG & graph node binding updated." };
}

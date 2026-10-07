"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase/admin";
import { assertAdmin, assertUser } from "@/lib/auth";
import type { ActionResult } from "@/components/ui";

/**
 * Role rule (decision from the original brief):
 *   manager -> may CREATE
 *   admin   -> may create, EDIT and DELETE
 */

function fail(e: unknown): ActionResult {
  return {
    ok: false,
    message: e instanceof Error ? e.message : "Something went wrong.",
  };
}

const text = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "").trim();
  return v === "" ? null : v;
};
const int = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "").trim();
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
};

/** "20;10" or "20, 10" -> [20, 10] */
function parsePackings(raw: string): number[] {
  return [
    ...new Set(
      raw
        .split(/[;,\s]+/)
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  ];
}

export async function saveProductAction(fd: FormData): Promise<ActionResult> {
  try {
    const id = String(fd.get("id") ?? "");
    if (id) await assertAdmin();
    else await assertUser();

    const categoryId = int(fd, "category_id");
    if (!categoryId) throw new Error("Choose a category.");
    const name = text(fd, "name");
    if (!name) throw new Error("Product name is required.");

    const low = int(fd, "reorder_low");
    const enough = int(fd, "reorder_enough");
    const good = int(fd, "reorder_good");
    const anyBand = low !== null || enough !== null || good !== null;
    if (anyBand) {
      if (low === null || enough === null || good === null) {
        throw new Error(
          "Set all three reorder levels, or leave all three blank.",
        );
      }
      if (!(low < enough && enough < good)) {
        throw new Error("Reorder levels must increase: Low < Enough < Good.");
      }
    }

    const packings = parsePackings(String(fd.get("packings") ?? ""));
    if (packings.length === 0) {
      throw new Error(
        "Enter at least one box packing, e.g. 20 (or 20;10 for two packings).",
      );
    }

    const row = {
      category_id: categoryId,
      code: text(fd, "code"),
      name,
      size: text(fd, "size"),
      thickness: text(fd, "thickness"),
      special_feature: text(fd, "special_feature"),
      finish: text(fd, "finish"),
      colour: text(fd, "colour"),
      material: text(fd, "material"),
      reorder_low: low,
      reorder_enough: enough,
      reorder_good: good,
    };

    let productId: number;
    if (id) {
      const { error } = await db
        .from("products")
        .update(row)
        .eq("id", Number(id));
      if (error) throw new Error(friendly(error.message));
      productId = Number(id);
    } else {
      const { data, error } = await db
        .from("products")
        .insert(row)
        .select("id")
        .single();
      if (error) throw new Error(friendly(error.message));
      productId = data.id;
    }

    // Replace packings, but never remove one that a bill already used.
    const { data: existing } = await db
      .from("product_packings")
      .select("id, pieces_per_box")
      .eq("product_id", productId);

    const keep = new Set(packings);
    for (const p of existing ?? []) {
      if (!keep.has(p.pieces_per_box)) {
        await db.from("product_packings").delete().eq("id", p.id);
      }
    }
    const have = new Set((existing ?? []).map((p) => p.pieces_per_box));
    const toAdd = packings.filter((p) => !have.has(p));
    if (toAdd.length) {
      await db.from("product_packings").insert(
        toAdd.map((pieces_per_box, i) => ({
          product_id: productId,
          pieces_per_box,
          is_default: i === 0 && have.size === 0,
        })),
      );
    }

    revalidatePath("/products");
    return { ok: true, message: id ? "Product updated." : "Product created." };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteProductAction(fd: FormData): Promise<ActionResult> {
  try {
    await assertAdmin();
    const id = Number(fd.get("id"));

    const { count } = await db
      .from("stock_movements")
      .select("id", { count: "exact", head: true })
      .eq("product_id", id);
    if ((count ?? 0) > 0) {
      throw new Error(
        "This product already has stock movements, so it cannot be deleted. Mark it inactive instead.",
      );
    }

    const { error } = await db.from("products").delete().eq("id", id);
    if (error) throw new Error(error.message);
    revalidatePath("/products");
    return { ok: true, message: "Product deleted." };
  } catch (e) {
    return fail(e);
  }
}

export async function setProductActiveAction(
  fd: FormData,
): Promise<ActionResult> {
  try {
    await assertAdmin();
    const { error } = await db
      .from("products")
      .update({ is_active: String(fd.get("active")) === "true" })
      .eq("id", Number(fd.get("id")));
    if (error) throw new Error(error.message);
    revalidatePath("/products");
    return { ok: true, message: "Updated." };
  } catch (e) {
    return fail(e);
  }
}

export async function saveCategoryAction(fd: FormData): Promise<ActionResult> {
  try {
    const id = String(fd.get("id") ?? "");
    if (id) await assertAdmin();
    else await assertUser();

    const name = text(fd, "name");
    if (!name) throw new Error("Category name is required.");

    const { error } = id
      ? await db.from("categories").update({ name }).eq("id", Number(id))
      : await db.from("categories").insert({ name });
    if (error) throw new Error(friendly(error.message));

    revalidatePath("/products");
    return { ok: true, message: id ? "Category renamed." : "Category added." };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteCategoryAction(
  fd: FormData,
): Promise<ActionResult> {
  try {
    await assertAdmin();
    const id = Number(fd.get("id"));
    const { count } = await db
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("category_id", id);
    if ((count ?? 0) > 0)
      throw new Error("This category still has products in it.");

    const { error } = await db.from("categories").delete().eq("id", id);
    if (error) throw new Error(error.message);
    revalidatePath("/products");
    return { ok: true, message: "Category deleted." };
  } catch (e) {
    return fail(e);
  }
}

function friendly(msg: string): string {
  if (msg.includes("products_identity_uniq")) {
    // The code alone no longer makes a product unique — two products may share
    // a code as long as something else about them differs. This fires only
    // when every single attribute matches, which really is the same product.
    return "A product with exactly these details already exists in this category — same code, size, thickness, feature, finish, colour and material. Change one of them, or edit the existing product.";
  }
  if (msg.includes("products_code_uniq")) {
    return "Another product in this category already uses that code.";
  }
  if (msg.includes("categories_name_key"))
    return "That category already exists.";
  if (msg.includes("reorder_ordered"))
    return "Reorder levels must increase: Low < Enough < Good.";
  return msg;
}

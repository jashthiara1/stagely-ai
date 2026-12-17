"use client";

import { useTransition } from "react";
import { deleteHouse } from "@/app/actions";

export default function DeleteHouseButton({ houseId, photoCount }: { houseId: string; photoCount: number }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      className="btn btn-danger"
      disabled={pending}
      onClick={() => {
        const what =
          photoCount > 0
            ? `Delete this house and its ${photoCount} photo${photoCount === 1 ? "" : "s"}? The photos and any listing videos are also removed from your Cloudinary account.`
            : "Delete this house?";
        if (!confirm(what)) return;
        startTransition(async () => {
          await deleteHouse(houseId);
        });
      }}
    >
      {pending ? "Deleting…" : "Delete house"}
    </button>
  );
}

"use client";

import { useActionState } from "react";
import Link from "next/link";
import { createHouse, type CreateHouseState } from "@/app/actions";
import styles from "./new.module.css";

export default function NewHouseForm() {
  const [state, action, pending] = useActionState<CreateHouseState, FormData>(createHouse, {});

  return (
    <form action={action} className={styles.form} noValidate>
      <div className="field">
        <label htmlFor="address">Street address</label>
        <input
          id="address"
          name="address"
          className="input"
          required
          maxLength={200}
          autoComplete="off"
          aria-invalid={Boolean(state.error)}
          aria-describedby={state.error ? "address-error" : undefined}
          autoFocus
        />
        {state.error && (
          <p id="address-error" className={styles.error}>
            {state.error}
          </p>
        )}
      </div>
      <div className="field">
        <label htmlFor="city">City</label>
        <input id="city" name="city" className="input" maxLength={120} autoComplete="off" />
      </div>
      <div className="field">
        <label htmlFor="notes">Notes</label>
        <textarea id="notes" name="notes" className="input" maxLength={2000} />
        <span className="hint">Only you see these. Optional.</span>
      </div>
      <div className={styles.actions}>
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? "Creating…" : "Create house"}
        </button>
        <Link href="/houses" className="btn btn-quiet">
          Cancel
        </Link>
      </div>
    </form>
  );
}

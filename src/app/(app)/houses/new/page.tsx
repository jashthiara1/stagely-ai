import type { Metadata } from "next";
import NewHouseForm from "./NewHouseForm";
import styles from "./new.module.css";

export const metadata: Metadata = { title: "New house" };

export default function NewHousePage() {
  return (
    <div className={`wrap ${styles.page}`}>
      <h1>New house</h1>
      <p className={styles.lede}>Add the listing’s address. You’ll upload its photos on the next screen.</p>
      <NewHouseForm />
    </div>
  );
}

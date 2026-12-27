import { toast } from "./core.js";

export function readBackupFile(input, restore, Reader = FileReader) {
  const file = input.files[0];
  if (!file) return false;
  const reader = new Reader();
  const fail = () => {
    input.value = "";
    toast("Could not read that backup file");
  };
  reader.onload = () => {
    input.value = "";
    restore(reader.result);
  };
  reader.onerror = fail;
  try {
    reader.readAsText(file);
    return true;
  } catch {
    fail();
    return false;
  }
}

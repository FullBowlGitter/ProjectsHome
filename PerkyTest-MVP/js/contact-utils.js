export const cleanPhoneForDial = value => {
  const cleaned = String(value ?? "").trim().replace(/[\s()\-.]/g, "");
  return /^[a-z][a-z0-9+.-]*:/i.test(cleaned) ? "" : cleaned;
};

export const cleanEmailForMailto = value => {
  const cleaned = String(value ?? "").trim().replace(/\s+/g, "");
  return /^[a-z][a-z0-9+.-]*:/i.test(cleaned) ? "" : cleaned;
};

export const cleanAddressForMaps = value => String(value ?? "").trim();

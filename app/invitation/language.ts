// Keep unqualified links intact. The original invitation defaults to Kannada.
export function invitationLanguage(search: string) {
  const lang = new URLSearchParams(search).get("lang");
  return lang === "en" || lang === "kn" ? lang : undefined;
}

import { cookies } from "next/headers";
import { LANG_COOKIE, isLang, translator, type Lang } from "./i18n";

export async function getLang(): Promise<Lang> {
  const value = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(value) ? value : "vi";
}
export async function getT() { return translator(await getLang()); }

async function r(s, t) {
  const e = (await s.json().catch(() => null))?.error?.message;
  return new Error(
    typeof e == "string" && e !== "" ? e : `the ${t} answered ${s.status}`
  );
}
export {
  r as f
};

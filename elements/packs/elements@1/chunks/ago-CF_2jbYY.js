function r(t, o) {
  const n = new Date(t).getTime(), e = (o.getTime() - n) / 1e3;
  return !Number.isFinite(n) || e < 60 ? "now" : e < 3600 ? `${Math.floor(e / 60)} min ago` : e < 86400 ? `${Math.floor(e / 3600)} h ago` : e < 7 * 86400 ? `${Math.floor(e / 86400)} d ago` : new Date(t).toLocaleDateString("en", { day: "numeric", month: "short" });
}
export {
  r as a
};

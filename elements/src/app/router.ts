/** A place in an app. An empty view is the first view. */
export type Route = { view: string; id?: string; mode?: "new" | "edit"; query: URLSearchParams };

const decode = (s: string): string => {
	try {
		return decodeURIComponent(s);
	} catch {
		return s;
	}
};

export function parseRoute(hash: string): Route {
	const [path = "", ...rest] = hash.replace(/^#\/?/, "").split("?");
	const [view = "", id, action] = path.split("/").map(decode);
	const route: Route = { view, query: new URLSearchParams(rest.join("?")) };
	if (id === "new") route.mode = "new";
	else if (id) {
		route.id = id;
		if (action === "edit") route.mode = "edit";
	}
	return route;
}

export function routeHref(r: Partial<Route>): string {
	const path = [r.view ?? ""];
	if (r.mode === "new") path.push("new");
	else if (r.id) {
		path.push(r.id);
		if (r.mode === "edit") path.push("edit");
	}
	const query = r.query?.toString();
	return `#/${path.map(encodeURIComponent).join("/")}${query ? `?${query}` : ""}`;
}

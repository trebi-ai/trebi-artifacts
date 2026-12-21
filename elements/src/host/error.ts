/** The message of an error envelope of the host, else "the <what> answered <status>". `what` names the route, for example "share route". */
export async function failure(res: Response, what: string): Promise<Error> {
	const body = (await res.json().catch(() => null)) as { error?: { message?: unknown } } | null;
	const message = body?.error?.message;
	return new Error(
		typeof message === "string" && message !== "" ? message : `the ${what} answered ${res.status}`,
	);
}

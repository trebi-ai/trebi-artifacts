// The car care data of the examples, on the records stand-in.
import data from "../../examples/app/records.json";
import type { RecordTypeInfo } from "../../src/runtime/protocol";
import { RecordsServer, record } from "./recordsServer";

export const startCarCare = (): RecordsServer => {
	const types = data.types as RecordTypeInfo[];
	const records = data.records.map((r) => record(r.type, r.id, r.fields, 1, types));
	return RecordsServer.start(records, types);
};

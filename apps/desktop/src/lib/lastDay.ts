/**
 * The last day Rust can report on. Unpaid bills as of this day are what is due
 * now, with every saved bill and receipt whatever its date: the same due as on
 * Parties, and the one Rust checks on save (FIN-18). As of today, a bill or a
 * receipt dated later would not count.
 */
export const LAST_DAY = '9998-12-31';

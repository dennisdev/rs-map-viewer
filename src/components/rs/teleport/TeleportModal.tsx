import { memo, useEffect, useMemo, useState } from "react";
import Modal from "react-modal";
import { GroupBase, SingleValue } from "react-select";

import { NpcSpawn } from "../../../mapviewer/data/npc/NpcSpawn";
import {
    Destination,
    addRecentTeleport,
    loadRecentTeleports,
} from "../../../mapviewer/data/search/RecentTeleports";
import {
    NpcSearchEntry,
    SearchData,
    loadSearchData,
} from "../../../mapviewer/data/search/SearchData";
import { Teleport } from "../../../mapviewer/data/transports/Transport";
import { OsrsSelect } from "../select/OsrsSelect";
import "./TeleportModal.css";

interface SearchOption extends Destination {
    /** NPCs found in several places open a place picker instead. */
    npc?: NpcSearchEntry;
}

type SearchGroup = GroupBase<SearchOption>;

interface TeleportModalProps {
    isOpen: boolean;
    teleports: Teleport[];
    npcSpawns: NpcSpawn[];
    onTeleport: (destination: Destination) => void;
    onRequestClose: () => void;
}

/** Options shown per group, so that every group stays visible. */
const MAX_GROUP_OPTIONS = 12;

function includesQuery(query: string, fields: (string | undefined)[]): boolean {
    return fields.some((field) => !!field && field.toLowerCase().includes(query));
}

function firstMatches<T>(items: T[], matches: (item: T) => boolean): T[] {
    const result: T[] = [];
    for (const item of items) {
        if (result.length >= MAX_GROUP_OPTIONS) {
            break;
        }
        if (matches(item)) {
            result.push(item);
        }
    }
    return result;
}

function floorDetail(plane: number): string | undefined {
    return plane > 0 ? `floor ${plane}` : undefined;
}

function formatOption(option: SearchOption) {
    return (
        <>
            {option.label}
            {option.detail && <span className="teleport-option-detail">{option.detail}</span>}
        </>
    );
}

export const TeleportModal = memo(function TeleportModal({
    isOpen,
    teleports,
    npcSpawns,
    onTeleport,
    onRequestClose,
}: TeleportModalProps): JSX.Element {
    const [searchData, setSearchData] = useState<SearchData>();
    const [loadFailed, setLoadFailed] = useState(false);
    const [input, setInput] = useState("");
    const [pendingNpc, setPendingNpc] = useState<NpcSearchEntry>();
    const [recent, setRecent] = useState(loadRecentTeleports);

    // The location list is only downloaded once the panel is opened.
    useEffect(() => {
        if (!isOpen || searchData) {
            return;
        }
        let cancelled = false;
        setLoadFailed(false);
        loadSearchData(npcSpawns)
            .then((data) => !cancelled && setSearchData(data))
            .catch(() => !cancelled && setLoadFailed(true));
        return () => {
            cancelled = true;
        };
    }, [isOpen, searchData, npcSpawns]);

    const groups = useMemo<SearchGroup[]>(() => {
        const query = input.trim().toLowerCase();
        const groups: SearchGroup[] = [];
        const addGroup = (label: string, options: SearchOption[]) => {
            if (options.length > 0) {
                groups.push({ label, options });
            }
        };

        if (!query) {
            addGroup("Recent", recent);
        }
        addGroup(
            "Teleport",
            firstMatches(teleports, (t) => includesQuery(query, [t.label, t.network])).map((t) => ({
                label: t.label,
                x: t.destination[0],
                y: t.destination[1],
                plane: t.destination[2],
                detail: t.network,
            })),
        );
        if (!query || !searchData) {
            return groups;
        }
        addGroup(
            "Location",
            firstMatches(searchData.locations, (l) => includesQuery(query, [l.name, l.region])).map(
                (l) => ({ label: l.name, x: l.x, y: l.y, plane: 0, detail: l.region }),
            ),
        );
        addGroup(
            "NPC",
            firstMatches(searchData.npcs, (n) => includesQuery(query, [n.name])).map((npc) => {
                const [place] = npc.places;
                return {
                    ...place,
                    label: npc.name,
                    detail: npc.places.length > 1 ? `${npc.places.length} places` : place.label,
                    npc,
                };
            }),
        );
        return groups;
    }, [input, teleports, searchData, recent]);

    const placeOptions = useMemo<SearchOption[]>(
        () =>
            (pendingNpc?.places ?? []).map((place) => ({
                ...place,
                detail: floorDetail(place.plane),
            })),
        [pendingNpc],
    );

    const teleport = (destination: Destination) => {
        setRecent(addRecentTeleport(destination));
        setPendingNpc(undefined);
        onTeleport(destination);
    };

    const onSearchChange = (option: SingleValue<SearchOption>) => {
        if (!option) {
            return;
        }
        setInput("");
        const { npc, ...destination } = option;
        if (npc && npc.places.length > 1) {
            setPendingNpc(npc);
        } else {
            teleport(destination);
        }
    };

    const onPlaceChange = (option: SingleValue<SearchOption>) => {
        if (option && pendingNpc) {
            teleport({ ...option, label: `${pendingNpc.name} (${option.label})` });
        }
    };

    const close = () => {
        setPendingNpc(undefined);
        setInput("");
        onRequestClose();
    };

    return (
        <Modal
            className="teleport-modal rs-border rs-background"
            overlayClassName="teleport-modal-overlay"
            isOpen={isOpen}
            onRequestClose={close}
        >
            <div className="teleport-close-button" onClick={close}></div>

            {pendingNpc ? (
                <>
                    <div className="teleport-header content-text">{pendingNpc.name}</div>
                    <div
                        className="teleport-back content-text"
                        onClick={() => setPendingNpc(undefined)}
                    >
                        ‹ Back
                    </div>
                    <div className="teleport-select">
                        <OsrsSelect<SearchOption>
                            options={placeOptions}
                            getOptionValue={(o) => `${o.x},${o.y},${o.plane}`}
                            formatOptionLabel={formatOption}
                            placeholder="Choose a place"
                            onChange={onPlaceChange}
                            autoFocus
                            defaultMenuIsOpen
                        />
                    </div>
                </>
            ) : (
                <>
                    <div className="teleport-header content-text">Teleport</div>
                    <div className="teleport-select">
                        <OsrsSelect<SearchOption, false, SearchGroup>
                            options={groups}
                            inputValue={input}
                            onInputChange={(value) => setInput(value)}
                            // Options are already filtered above.
                            filterOption={() => true}
                            getOptionValue={(o) => `${o.label}|${o.x},${o.y},${o.plane}`}
                            formatOptionLabel={formatOption}
                            placeholder={
                                searchData
                                    ? "Search teleports, locations, NPCs…"
                                    : loadFailed
                                      ? "Search teleports (locations unavailable)"
                                      : "Search teleports…"
                            }
                            noOptionsMessage={() =>
                                input.trim() ? "No matches" : "Type to search"
                            }
                            onChange={onSearchChange}
                            autoFocus
                            defaultMenuIsOpen
                        />
                    </div>
                </>
            )}
        </Modal>
    );
});

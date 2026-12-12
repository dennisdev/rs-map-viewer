import { memo, useMemo } from "react";
import Modal from "react-modal";
import { SingleValue } from "react-select";

import { Destination } from "../../../mapviewer/data/search/RecentTeleports";
import {
    TransportChoice,
    TransportEdge,
    buildTransportChoices,
    pickDestination,
} from "../../../mapviewer/data/transports/Transport";
import { OsrsSelect } from "../select/OsrsSelect";
import "./TeleportModal.css";

interface TransportChoicesModalProps {
    /** Edges of the clicked transport; the modal is open while non-empty. */
    edges: TransportEdge[];
    title: string;
    onTeleport: (destination: Destination) => void;
    onRequestClose: () => void;
}

/** Destination picker for transports with several destinations (spirit trees, ...). */
export const TransportChoicesModal = memo(function TransportChoicesModal({
    edges,
    title,
    onTeleport,
    onRequestClose,
}: TransportChoicesModalProps): JSX.Element {
    const choices = useMemo(() => buildTransportChoices(edges), [edges]);

    const onChange = (choice: SingleValue<TransportChoice>) => {
        if (choice) {
            const [x, y, plane] = pickDestination(choice);
            onTeleport({ label: choice.label, x, y, plane });
        }
    };

    return (
        <Modal
            className="teleport-modal rs-border rs-background"
            overlayClassName="teleport-modal-overlay"
            isOpen={edges.length > 0}
            onRequestClose={onRequestClose}
        >
            <div className="teleport-close-button" onClick={onRequestClose}></div>
            <div className="teleport-header content-text">{title}</div>
            <div className="teleport-select">
                <OsrsSelect<TransportChoice>
                    options={choices}
                    getOptionValue={(choice) => choice.label}
                    placeholder="Choose destination"
                    onChange={onChange}
                    autoFocus
                />
            </div>
        </Modal>
    );
});

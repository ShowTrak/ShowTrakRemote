// A client and the server not talking because of encryption.
//
// The server marks a client it is turning away, or that is turning it away,
// with `EncryptionBlock` (Server 3.38.0+). To a list that only knows Online
// and Offline such a client reads as Offline, which hides the one thing the
// operator needs: the machine is there, switched on and trying.
//
//   Refused   the server is turning the client away ('required': encryption is
//             required and it connected without it; 'key': its key is not the
//             one on record)
//   Refusing  the client is turning the server away ('certificate': it trusts
//             a different server's certificate)
//
// These are the desk's words and the desk's sentences, so the same client
// reads the same on the phone. The SDK's ClientView does not name the fields
// yet; the server sends them all the same, and they are read here as the
// unknown values they are. A server that predates them sends nothing, and
// every answer here is then the one from before.

export type ClientEncryptionBlock = 'required' | 'key' | 'certificate';

/** The part of a client this file reads. Every field may be absent. */
export interface ConnectionSubject {
  Online?: boolean | null;
  Encrypted?: unknown;
  EncryptionBlock?: unknown;
}

/** Why the client and the server are not talking, or null when they are (or it is just off). */
export function EncryptionBlockOf(
  client: ConnectionSubject | null | undefined
): ClientEncryptionBlock | null {
  const Block = client ? client.EncryptionBlock : null;
  return Block === 'required' || Block === 'key' || Block === 'certificate' ? Block : null;
}

/** 'Refused' or 'Refusing' for a client that is there but not let in; null otherwise. */
export function BlockedStatusWord(
  client: ConnectionSubject | null | undefined
): 'Refused' | 'Refusing' | null {
  if (!client || client.Online) return null;
  const Block = EncryptionBlockOf(client);
  if (!Block) return null;
  return Block === 'certificate' ? 'Refusing' : 'Refused';
}

const REASONS: Record<ClientEncryptionBlock, string> = {
  required: 'Encryption is required and this client is not using it',
  key: 'Its encryption key does not match',
  certificate: "It trusts a different server's certificate",
};

/** The reason on its own, for the line under a client's name. Null when nothing is refused. */
export function BlockedReason(client: ConnectionSubject | null | undefined): string | null {
  if (!BlockedStatusWord(client)) return null;
  const Block = EncryptionBlockOf(client);
  return Block ? REASONS[Block] : null;
}

/** Whether the server said anything about how the client is connected (older ones do not). */
export function KnowsConnection(client: ConnectionSubject | null | undefined): boolean {
  if (!client) return false;
  return typeof client.Encrypted === 'boolean' || EncryptionBlockOf(client) !== null;
}

/** How the client is connected, as the desk's Connection field words it. */
export function ConnectionText(client: ConnectionSubject | null | undefined): string {
  if (!client) return 'Not connected';
  const Block = EncryptionBlockOf(client);
  if (Block === 'key') return 'Refused - its encryption key does not match';
  if (Block === 'required') {
    return 'Refused - encryption is required and this client is not using it';
  }
  if (Block === 'certificate') {
    return "Refusing this server - it trusts a different server's certificate";
  }
  if (!client.Online) return 'Not connected';
  if (client.Encrypted === true) return 'Encrypted';
  if (client.Encrypted === false) return 'Not encrypted';
  return 'Connected';
}

/** What puts it right. None of it can be done from the phone: it says where. */
export function BlockedRemedy(client: ConnectionSubject | null | undefined): string | null {
  if (!BlockedStatusWord(client)) return null;
  switch (EncryptionBlockOf(client)) {
    case 'required':
      return 'Client Encryption is set to Required on the server. Update ShowTrak Client on this machine, or set Client Encryption to Preferred in the server settings.';
    case 'key':
      return 'If this client was reset or reinstalled, reset its encryption key from its Info tab on the server.';
    case 'certificate':
      return "If the server was replaced, import the old server's identity on the new one. Otherwise reset the client at its own machine and adopt it again.";
    default:
      return null;
  }
}

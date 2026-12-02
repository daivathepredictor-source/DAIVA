import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { GoogleAuthProvider, User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth } from '../firebase';
import { ConnectionLinkEdge, SeekerConnectionRecord } from '../types';
import {
  UserPrivateIdentityState,
  ensureSingleProfileMigration,
  subscribeToMyConnectionEdges,
  subscribeToSharedSeekers,
  subscribeToUserPrivateIdentity,
  updateMySeekerPresence,
  upsertUserPrivateProfile,
} from '../utils/firestoreConnections';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  isVerified: boolean;
  sharedSeekers: SeekerConnectionRecord[];
  myProfile: SeekerConnectionRecord | null;
  myIdentity: UserPrivateIdentityState | null;
  connectionEdges: ConnectionLinkEdge[];
  pendingIncomingCount: number;
  transferredCount: number;
  cloudError: string | null;
  clearCloudError: () => void;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue>({
  user: null,
  authReady: false,
  isVerified: false,
  sharedSeekers: [],
  myProfile: null,
  myIdentity: null,
  connectionEdges: [],
  pendingIncomingCount: 0,
  transferredCount: 0,
  cloudError: null,
  clearCloudError: () => {},
  signInWithGoogle: async () => {},
  logout: async () => {},
});

export const useFirebase = () => useContext(FirebaseContext);

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [rawSeekers, setRawSeekers] = useState<SeekerConnectionRecord[]>([]);
  const [allRawDocs, setAllRawDocs] = useState<SeekerConnectionRecord[]>([]);
  const [seekersLoaded, setSeekersLoaded] = useState<boolean>(false);
  const [connectionEdges, setConnectionEdges] = useState<ConnectionLinkEdge[]>([]);
  const [myIdentity, setMyIdentity] = useState<UserPrivateIdentityState | null>(null);
  const [transferredCount, setTransferredCount] = useState<number>(0);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const migrationAttemptedRef = useRef<boolean>(false);

  const isVerified = Boolean(user && user.emailVerified);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (nextUser && nextUser.emailVerified) {
        upsertUserPrivateProfile(nextUser).catch((err) => {
          console.error('Failed to sync private user profile:', err);
        });
      } else {
        setRawSeekers([]);
        setAllRawDocs([]);
        setSeekersLoaded(false);
        setConnectionEdges([]);
        setMyIdentity(null);
        migrationAttemptedRef.current = false;
      }
    });

    return () => unsubscribe();
  }, []);

  // Only attach real-time Firestore listeners once auth is ready and user is verified via Google
  useEffect(() => {
    if (!authReady || !user || !isVerified) {
      return;
    }

    const unsubSeekers = subscribeToSharedSeekers(
      (records) => {
        setRawSeekers(records);
        setSeekersLoaded(true);
        setCloudError(null);
      },
      (err: any) => {
        setCloudError(err?.message || 'Unable to sync ROHINI directory.');
      },
      (rawDocs) => {
        setAllRawDocs(rawDocs);
      }
    );

    const unsubConnections = subscribeToMyConnectionEdges(
      user.uid,
      (edges) => {
        setConnectionEdges(edges);
      },
      (err: any) => {
        console.error('Connection listener error:', err);
      }
    );

    const unsubIdentity = subscribeToUserPrivateIdentity(
      user.uid,
      (state) => {
        setMyIdentity(state);
      },
      (err: any) => {
        console.error('Private identity listener error:', err);
      }
    );

    return () => {
      unsubSeekers();
      unsubConnections();
      unsubIdentity();
    };
  }, [authReady, user, isVerified]);

  // Enforce 1 single profile per Google account on initial snapshot load
  useEffect(() => {
    if (!authReady || !user || !isVerified || !seekersLoaded || migrationAttemptedRef.current) {
      return;
    }
    migrationAttemptedRef.current = true;
    ensureSingleProfileMigration(user, allRawDocs)
      .then((count) => {
        if (count > 0) {
          setTransferredCount(count);
        }
      })
      .catch((err: any) => {
        setCloudError(err?.message || 'Failed to sync your linked ROHINI profile.');
      });
  }, [authReady, user, isVerified, seekersLoaded, allRawDocs]);

  const myProfile = useMemo(() => {
    if (!user) return null;
    return (
      rawSeekers.find((r) => r.id === user.uid) ||
      rawSeekers.find((r) => r.ownerUid === user.uid) ||
      null
    );
  }, [rawSeekers, user]);

  const hasMyProfile = Boolean(myProfile);

  // Real-time online/offline presence heartbeat while signed in with a linked profile
  useEffect(() => {
    if (!authReady || !user || !isVerified || !hasMyProfile) {
      return;
    }

    const uid = user.uid;
    const syncPresence = (online: boolean) => {
      updateMySeekerPresence(uid, online).catch((err) => {
        console.error('Presence update failed:', err);
      });
    };

    syncPresence(typeof document === 'undefined' ? true : document.visibilityState !== 'hidden');

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncPresence(true);
      }
    }, 45_000);

    const handleVisibilityChange = () => {
      syncPresence(document.visibilityState === 'visible');
    };

    const handlePageExit = () => {
      syncPresence(false);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageExit);
    window.addEventListener('beforeunload', handlePageExit);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageExit);
      window.removeEventListener('beforeunload', handlePageExit);
    };
  }, [authReady, user, isVerified, hasMyProfile]);

  const pendingIncomingCount = useMemo(() => {
    if (!user) return 0;
    return connectionEdges.filter(
      (edge) => edge.toOwnerUid === user.uid && edge.status === 'pending'
    ).length;
  }, [connectionEdges, user]);

  const sharedSeekers = useMemo(() => {
    if (!user) return rawSeekers;
    return rawSeekers.map((rec) => {
      const targetOwner = rec.ownerUid || rec.id;
      if (targetOwner === user.uid || rec.id === user.uid) {
        return {
          ...rec,
          connected: false,
          connectionStatus: 'none' as const,
          connectionEdgeId: undefined,
        };
      }

      const matchingEdges = connectionEdges.filter(
        (edge) =>
          (edge.fromUid === user.uid &&
            (edge.toSeekerId === rec.id || edge.toOwnerUid === targetOwner)) ||
          (edge.toOwnerUid === user.uid &&
            (edge.fromUid === targetOwner || edge.fromSeekerId === rec.id))
      );

      if (matchingEdges.length === 0) {
        return {
          ...rec,
          connected: false,
          connectionStatus: 'none' as const,
          connectionEdgeId: undefined,
        };
      }

      // Prefer a connected edge if multiple exist
      const connectedEdge = matchingEdges.find((e) => e.status === 'connected');
      if (connectedEdge) {
        return {
          ...rec,
          connected: true,
          connectionStatus: 'connected' as const,
          connectionEdgeId: connectedEdge.id,
        };
      }

      const outgoingPending = matchingEdges.find((e) => e.fromUid === user.uid);
      if (outgoingPending) {
        return {
          ...rec,
          connected: false,
          connectionStatus: 'pending_sent' as const,
          connectionEdgeId: outgoingPending.id,
        };
      }

      const incomingPending = matchingEdges[0];
      return {
        ...rec,
        connected: false,
        connectionStatus: 'pending_received' as const,
        connectionEdgeId: incomingPending.id,
      };
    });
  }, [rawSeekers, connectionEdges, user]);

  const signInWithGoogle = async () => {
    setCloudError(null);
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
  };

  const logout = async () => {
    if (user && isVerified && myProfile) {
      await updateMySeekerPresence(user.uid, false).catch(() => {});
    }
    await signOut(auth);
    setRawSeekers([]);
    setAllRawDocs([]);
    setSeekersLoaded(false);
    setConnectionEdges([]);
    setMyIdentity(null);
    setTransferredCount(0);
    migrationAttemptedRef.current = false;
  };

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        isVerified,
        sharedSeekers,
        myProfile,
        myIdentity,
        connectionEdges,
        pendingIncomingCount,
        transferredCount,
        cloudError,
        clearCloudError: () => setCloudError(null),
        signInWithGoogle,
        logout,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

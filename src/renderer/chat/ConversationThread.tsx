import { memo, useEffect, useMemo, useState, useRef, useCallback } from 'react';
import {
  FiBell,
  FiBellOff,
  FiBookmark,
  FiCalendar,
  FiClock,
  FiMail,
  FiMapPin,
  FiMoreVertical,
  FiPhone,
  FiRefreshCw,
  FiTrash2,
  FiUsers,
  FiVideo,
} from 'react-icons/fi';
import {
  filterMessagesForBlockPolicy,
  isViewerBlockedByPeer,
} from '../../shared/blocking';
import type { ConversationItem, PresenceStatus } from '../../shared/chat';
import { canViewPeerPresence } from '../../shared/presencePrivacy';
import { sidebarPresenceStatusForPeer } from '../../shared/presence';
import {
  buildConversationSnoozePayload,
  CONVERSATION_SNOOZE_OPTIONS,
  formatConversationSnoozeUntil,
  formatHubMemberSubtitle,
  readConversationSnoozed,
  readHubMemberStats,
} from '../../shared/chat';
import type { GifPickerItem } from '../../shared/gifs';
import type { MessageItem } from '../../shared/messages';
import type { ConversationScrollSnapshot } from '../conversationScrollCache';
import {
  filterMainChatMessages,
  isThreadReply,
  formatMessagePreview,
} from '../../shared/messages';
import { useFlexAiSuggestedReplies } from '../hooks/useFlexAiSuggestedReplies';
import { sendThreadTextReply } from './threadReplySend';
import { validateSearchInput } from '../../shared/search';
import { filterEditableMessageMedia, messageEditHasChanges } from '../../shared/messageEditPlan';
import { canEditMessage, findLastEditableOwnMessage } from '../../shared/messageComposer';
import { MessageEditAttachments } from './MessageEditAttachments';
import {
  buildPendingAttachment,
  revokePendingAttachments,
  type PendingAttachment,
} from './pendingAttachments';
import {
  loadMessageSearch,
  loadPinnedMessages,
  setConversationFavorite,
  updateConversationNotificationSettings,
  markConversationUnread,
  clearConversationHistory,
  deleteConversation,
  leaveConversation,
} from '../chatApi';
import { generateAiReply } from '../extrasApi';
import { useConfirm } from '../ui/ConfirmDialog';
import { useToast } from '../ui/Toast';
import { PinIcon, SearchIcon, SparkleIcon } from './ChatIcons';
import { ForwardMessageModal } from './ForwardMessageModal';
import { InConversationSearchBar } from './InConversationSearchBar';
import { ChatTypingIndicator } from './ChatTypingIndicator';
import { ComposerSuggestionBar } from './ComposerSuggestionBar';
import { MessageInput, type MessageInputHandle } from './MessageInput';
import { MessageList } from './MessageList';
import { PinnedMessageBanner } from './PinnedMessageBanner';
import { ContactInfoPanel } from './ContactInfoPanel';
import { GroupSidebar } from './GroupSidebar';
import { GroupMembersPanel } from './GroupMembersPanel';
import { ThreadSidebar } from './ThreadSidebar';
import { areConversationThreadPropsEqual } from './conversationThreadCompare';
import { perfRecordRender } from '../dev/perfInstrumentation';
import type { ChatTypingParticipant } from '../features/chat/lib/chatPageHelpers';

export type ConversationThreadProps = {
  conversation: ConversationItem;
  hubDetails?: Record<string, unknown> | null;
  conversationDetails?: Record<string, unknown> | null;
  conversations: ConversationItem[];
  messages: MessageItem[];
  draft: string;
  loading: boolean;
  /** Background refresh after open/switch — suppress scroll churn until cleared. */
  threadSyncing?: boolean;
  error: string;
  draftError: string;
  typingParticipants?: ChatTypingParticipant[];
  isSending: boolean;
  onDraftChange: (value: string) => void;
  onComposerBlur?: () => void;
  onDraftReplyToIdChange?: (replyToId: string | null) => void;
  onSend: (replyToId?: string, contentOverride?: string) => void;
  onRetryMessage?: (messageId: string) => void;
  onSendMedia?: (item: GifPickerItem, kind: 'gif' | 'sticker', replyToId?: string, threadRootId?: string) => void;
  onSendFile?: (file: File, caption?: string, replyToId?: string, threadRootId?: string) => void;
  onSendFiles?: (files: File[], caption?: string, replyToId?: string, threadRootId?: string) => void;
  onSendVoice?: (file: File, caption?: string, replyToId?: string, threadRootId?: string) => void;
  onUnauthorized: (status?: number) => boolean;
  currentUserId: string | null;
  currentUserDisplayName?: string;
  currentUserInitials?: string;
  onProfileImageClick?: (imageUrl: string) => void;
  onAddReaction: (messageId: string, emoji: string, options?: { remove?: boolean }) => void;
  onEditMessage: (
    messageId: string,
    content: string,
    options?: { keptMedia?: MessageItem['media']; addedFile?: File | null },
  ) => void | Promise<boolean>;
  onDeleteMessage: (messageId: string, scope: 'me' | 'everyone') => void;
  onForwardMessage: (messageId: string, targetConversationIds: string[]) => Promise<string | null>;
  onPinMessage: (messageId: string, isPinned: boolean) => void;
  onSaveMessage: (messageId: string) => void;
  onUnsaveMessage: (messageId: string) => void;
  savedMessageIds?: ReadonlySet<string>;
  onVotePoll?: (messageId: string, optionId: string) => void;
  onConversationUpdated?: () => void;
  onHistoryCleared?: (conversationId: string) => void;
  onNotificationsSnoozedChange?: (snoozed: boolean) => void;
  onTogglePin?: (conversationId: string, isPinned: boolean) => void;
  onHubDeleted?: () => void;
  onConversationDeleted?: (conversationId: string) => void;
  pinnedMessageIds?: string[];
  onOpenCalendar?: () => void;
  onOpenCalendarEvent?: (eventId: string) => void;
  focusMessageId?: string | null;
  unreadAnchorMessageId?: string | null;
  scrollRestoreKey?: number;
  initialScrollSnapshot?: ConversationScrollSnapshot | null;
  onSaveScrollPosition?: (snapshot: ConversationScrollSnapshot) => void;
  hasMoreOlder?: boolean;
  loadingOlder?: boolean;
  onLoadOlder?: () => boolean | void;
  onFocusMessageHandled?: () => void;
  onStartVoiceCall?: () => void;
  onStartVideoCall?: () => void;
  callBusy?: boolean;
  onOpenFlexAi?: () => void;
  onThreadReplySent?: (threadRootId: string) => void;
  onThreadMessagesRegistered?: () => void;
  onSummarizeUnread?: () => void;
  sendProgressByMessageId?: Record<string, number>;
  pollVotingMessageId?: string | null;
  onBlockedUsersChanged?: () => void;
  blockedUserIds?: ReadonlySet<string>;
  blockedByPeerIds?: ReadonlySet<string>;
  presenceByUserId?: ReadonlyMap<string, PresenceStatus>;
  viewerSharePresence?: boolean;
  onRefreshPeerPresence?: (peerUserId: string) => void;
  onMessageHubMember?: (userId: string, displayName: string) => void;
  onVoiceCallHubMember?: (userId: string, displayName: string) => void;
  onVideoCallHubMember?: (userId: string, displayName: string) => void;
  onBindSearchShortcut?: (open: () => void) => void;
  onOpenMemberProfile?: (
    anchor: {
      userId: string;
      displayName: string;
      avatarUrl?: string | null;
      avatarInitials?: string;
    },
    position: { top: number; left: number },
  ) => void;
};

function ConversationThreadComponent({
  conversation,
  hubDetails = null,
  conversationDetails = null,
  conversations,
  messages,
  draft,
  loading,
  threadSyncing = false,
  error,
  draftError,
  typingParticipants = [],
  isSending,
  onDraftChange,
  onComposerBlur,
  onDraftReplyToIdChange,
  onSend,
  onRetryMessage,
  onSendMedia,
  onSendFile,
  onSendFiles,
  onSendVoice,
  onUnauthorized,
  currentUserId,
  currentUserDisplayName = 'You',
  currentUserInitials = '?',
  onProfileImageClick,
  onAddReaction,
  onEditMessage,
  onDeleteMessage,
  onForwardMessage,
  onPinMessage,
  onSaveMessage,
  onUnsaveMessage,
  onSummarizeUnread,
  sendProgressByMessageId = {},
  pollVotingMessageId = null,
  savedMessageIds = new Set<string>(),
  onVotePoll,
  onConversationUpdated,
  onHistoryCleared,
  onNotificationsSnoozedChange,
  onTogglePin,
  onHubDeleted,
  onConversationDeleted,
  pinnedMessageIds = [],
  onOpenCalendar,
  onOpenCalendarEvent,
  focusMessageId = null,
  unreadAnchorMessageId = null,
  scrollRestoreKey = 0,
  initialScrollSnapshot = null,
  onSaveScrollPosition,
  hasMoreOlder = false,
  loadingOlder = false,
  onLoadOlder,
  onFocusMessageHandled,
  onStartVoiceCall,
  onStartVideoCall,
  callBusy = false,
  onOpenFlexAi,
  onThreadReplySent,
  onThreadMessagesRegistered,
  onBlockedUsersChanged,
  blockedUserIds,
  blockedByPeerIds,
  presenceByUserId,
  viewerSharePresence = true,
  onRefreshPeerPresence,
  onMessageHubMember,
  onVoiceCallHubMember,
  onVideoCallHubMember,
  onBindSearchShortcut,
  onOpenMemberProfile,
}: ConversationThreadProps) {
  perfRecordRender('ConversationThread');

  const toast = useToast();
  const confirm = useConfirm();
  const composerRef = useRef<MessageInputHandle>(null);
  const attachmentOverlayRootRef = useRef<HTMLDivElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchError, setSearchError] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResultCount, setSearchResultCount] = useState(0);
  const [highlightedMessageIds, setHighlightedMessageIds] = useState<string[]>([]);
  const [searchActiveMatchIndex, setSearchActiveMatchIndex] = useState(0);
  const searchMatchIdsRef = useRef<string[]>([]);
  const [forwardMessageId, setForwardMessageId] = useState<string | null>(null);
  const [forwardLoading, setForwardLoading] = useState(false);
  const [forwardError, setForwardError] = useState('');
  const [replyingToMessage, setReplyingToMessage] = useState<MessageItem | null>(null);
  const [composerEditMessage, setComposerEditMessage] = useState<MessageItem | null>(null);
  const [composerEditSaving, setComposerEditSaving] = useState(false);
  const [editKeptMedia, setEditKeptMedia] = useState<MessageItem['media']>([]);
  const [editPendingAttachments, setEditPendingAttachments] = useState<PendingAttachment[]>([]);
  const composerEditFileInputRef = useRef<HTMLInputElement>(null);
  const composerDraftBackupRef = useRef('');
  const [aiReplyLoadingMessageId, setAiReplyLoadingMessageId] = useState<string | null>(null);
  const [sendingSuggestionText, setSendingSuggestionText] = useState<string | null>(null);
  const [threadRootMessage, setThreadRootMessage] = useState<MessageItem | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pinnedPanelOpen, setPinnedPanelOpen] = useState(false);
  const [loadedPinnedMessages, setLoadedPinnedMessages] = useState<MessageItem[]>([]);
  const [pinnedBannerDismissed, setPinnedBannerDismissed] = useState(false);
  const [pinnedBannerIndex, setPinnedBannerIndex] = useState(0);
  const [bannerScrollTargetId, setBannerScrollTargetId] = useState<string | null>(null);
  const [threadStickToBottom, setThreadStickToBottom] = useState(true);
  const [scrollRequestKey, setScrollRequestKey] = useState(0);
  const [menuBusy, setMenuBusy] = useState(false);
  const [snoozeMenuOpen, setSnoozeMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const highlightTimeoutsRef = useRef<number[]>([]);

  // Close menu on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    if (menuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [menuOpen]);

  const title = conversation.isSelf ? `${conversation.title} (Yourself)` : conversation.title;

  function presenceLabel(status: PresenceStatus | null): string | null {
    if (!status) {
      return null;
    }

    if (status === 'online') return 'Online';
    if (status === 'away') return 'Away';
    if (status === 'dnd') return 'Do not disturb';
    if (status === 'offline') return 'Offline';
    return null;
  }

  const isDirectContact =
    conversation.kind === 'direct' && !conversation.isSelf && Boolean(conversation.peerUserId);
  const isGroupConversation = conversation.kind === 'group' || conversation.kind === 'hub';
  const peerBlockedByCurrentUser =
    isDirectContact &&
    conversation.peerUserId != null &&
    blockedUserIds?.has(conversation.peerUserId) === true;
  const peerBlockedViewer =
    isDirectContact &&
    conversation.peerUserId != null &&
    isViewerBlockedByPeer(conversation.peerUserId, blockedByPeerIds ?? new Set());

  const peerPresenceVisible =
    isDirectContact &&
    Boolean(conversation.peerUserId) &&
    canViewPeerPresence(
      { id: currentUserId ?? '', sharePresence: true },
      {
        id: conversation.peerUserId ?? '',
        sharePresence: conversation.peerSharePresence ?? true,
      },
    );

  const directPeerPresence = useMemo(() => {
    if (!peerPresenceVisible || !conversation.peerUserId) {
      return null;
    }

    return sidebarPresenceStatusForPeer(
      presenceByUserId ?? new Map(),
      conversation.peerUserId,
      conversation.status,
    );
  }, [
    peerPresenceVisible,
    conversation.peerUserId,
    conversation.status,
    presenceByUserId,
  ]);

  useEffect(() => {
    if (!isDirectContact || !conversation.peerUserId || peerBlockedViewer) {
      return;
    }

    onRefreshPeerPresence?.(conversation.peerUserId);
  }, [conversation.id, conversation.peerUserId, isDirectContact, onRefreshPeerPresence, peerBlockedViewer]);

  const subtitle = (() => {
    if (conversation.isSelf) {
      return 'Message yourself';
    }

    if (conversation.kind === 'hub') {
      const stats = readHubMemberStats(hubDetails ?? conversationDetails ?? null);
      if (stats.memberCount > 0) {
        return formatHubMemberSubtitle(stats.memberCount, stats.adminCount);
      }

      return 'Hub';
    }

    if (peerBlockedViewer) {
      return '';
    }

    if (peerPresenceVisible && directPeerPresence) {
      return presenceLabel(directPeerPresence) ?? 'Available';
    }

    return presenceLabel(conversation.status) ?? 'Available';
  })();

  const statusMessageLine = (() => {
    if (conversation.isSelf || conversation.kind !== 'direct' || peerBlockedViewer) {
      return '';
    }

    return conversation.peerStatusMessage?.trim() ?? '';
  })();

  useEffect(() => {
    setSearchOpen(false);
    setSearchQuery('');
    setSearchError('');
    setSearchResultCount(0);
    setHighlightedMessageIds([]);
    setForwardMessageId(null);
    setForwardLoading(false);
    setForwardError('');
    setReplyingToMessage(null);
    setComposerEditMessage(null);
    setComposerEditSaving(false);
    setEditKeptMedia([]);
    setEditPendingAttachments((pending) => {
      revokePendingAttachments(pending);
      return [];
    });
    composerDraftBackupRef.current = '';
    setThreadRootMessage(null);
    setSettingsOpen(false);
    setMenuOpen(false);
    setSnoozeMenuOpen(false);
    setPinnedPanelOpen(false);
    setPinnedBannerDismissed(false);
    setPinnedBannerIndex(0);
    setBannerScrollTargetId(null);
    setScrollRequestKey(0);
    setLoadedPinnedMessages([]);
    highlightTimeoutsRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
    highlightTimeoutsRef.current = [];
  }, [conversation.id]);

  useEffect(() => {
    const composerBlocked =
      (loading && messages.length === 0) || peerBlockedByCurrentUser || peerBlockedViewer;

    if (composerBlocked) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      composerRef.current?.focusComposer();
    });

    return () => window.cancelAnimationFrame(frame);
  }, [conversation.id, loading, peerBlockedByCurrentUser, peerBlockedViewer]);

  useEffect(() => {
    setThreadStickToBottom(true);
  }, [conversation.id]);

  useEffect(() => {
    return () => {
      highlightTimeoutsRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
      highlightTimeoutsRef.current = [];
    };
  }, []);

  useEffect(() => {
    onDraftReplyToIdChange?.(replyingToMessage?.id ?? null);
  }, [onDraftReplyToIdChange, replyingToMessage?.id]);

  useEffect(() => {
    let cancelled = false;

    void loadPinnedMessages(conversation.id).then((result) => {
      if (cancelled) {
        return;
      }

      setLoadedPinnedMessages(result.ok ? result.data : []);
    });

    return () => {
      cancelled = true;
    };
  }, [conversation.id]);

  const pinnedMessages = useMemo(() => {
    const byId = new Map<string, MessageItem>();

    for (const message of loadedPinnedMessages) {
      byId.set(message.id, message);
    }

    for (const message of messages) {
      if (message.pinnedAt || pinnedMessageIds.includes(message.id)) {
        byId.set(message.id, message);
      }
    }

    for (const [id] of [...byId.entries()]) {
      const live = messages.find((item) => item.id === id);

      if (live && !live.pinnedAt && !pinnedMessageIds.includes(id)) {
        byId.delete(id);
      }
    }

    return [...byId.values()].sort((left, right) => {
      const leftTime = Date.parse(left.pinnedAt ?? left.createdAt);
      const rightTime = Date.parse(right.pinnedAt ?? right.createdAt);

      if (!Number.isNaN(leftTime) && !Number.isNaN(rightTime) && leftTime !== rightTime) {
        return rightTime - leftTime;
      }

      return right.createdAt.localeCompare(left.createdAt);
    });
  }, [loadedPinnedMessages, messages, pinnedMessageIds]);

  const mainChatMessages = useMemo(() => {
    const main = filterMainChatMessages(messages);
    return filterMessagesForBlockPolicy(
      main,
      conversation.kind,
      blockedUserIds ?? new Set(),
      currentUserId,
    );
  }, [blockedUserIds, conversation.kind, currentUserId, messages]);
  const threadsEnabled = conversation.kind === 'hub';

  const composerInputDisabled =
    (loading && messages.length === 0) || peerBlockedByCurrentUser || peerBlockedViewer;

  const flexAiSuggestionsEnabled =
    !composerEditMessage &&
    !composerInputDisabled &&
    !threadRootMessage &&
    !searchOpen &&
    !replyingToMessage;

  const flexAiSuggestions = useFlexAiSuggestedReplies({
    conversationId: conversation.id,
    messages: mainChatMessages,
    enabled: flexAiSuggestionsEnabled,
  });

  const showFlexAiSuggestionRow =
    flexAiSuggestionsEnabled &&
    !isSending &&
    !draft.trim() &&
    flexAiSuggestions.hasTarget &&
    (flexAiSuggestions.loading || flexAiSuggestions.suggestions.length > 0);

  const showComposerSuggestionBar =
    typingParticipants.length > 0 || showFlexAiSuggestionRow;

  const handleAiReplyMessage = useCallback(
    async (messageId: string) => {
      const message = messages.find((item) => item.id === messageId);
      if (!message || message.isOwn) {
        return;
      }

      const messageContent = formatMessagePreview(message).trim() || message.content.trim();
      if (!messageContent) {
        toast.error('Nothing to reply to in this message.');
        return;
      }

      setReplyingToMessage(message);
      setAiReplyLoadingMessageId(messageId);

      const result = await generateAiReply(messageContent);
      setAiReplyLoadingMessageId(null);

      if (!result.ok) {
        if (!onUnauthorized(result.status)) {
          toast.error(result.error);
        }
        return;
      }

      const replyText = result.data.text.trim();
      if (!replyText) {
        toast.error('AI returned an empty reply.');
        return;
      }

      onDraftChange(replyText);
    },
    [messages, onDraftChange, onUnauthorized, toast],
  );

  const featuredPinnedMessage =
    pinnedMessages[pinnedBannerIndex % Math.max(pinnedMessages.length, 1)] ?? null;

  useEffect(() => {
    setPinnedBannerDismissed(false);
    setPinnedBannerIndex(0);
  }, [pinnedMessages.map((message) => message.id).join('|')]);

  const notificationsSnoozedFromProps =
    conversation.notificationsSnoozed === true || readConversationSnoozed(conversationDetails);
  const [notificationsSnoozed, setNotificationsSnoozed] = useState(notificationsSnoozedFromProps);

  useEffect(() => {
    setNotificationsSnoozed(notificationsSnoozedFromProps);
  }, [conversation.id, notificationsSnoozedFromProps]);

  const scrollToMessageInThread = useCallback((messageId: string) => {
    setBannerScrollTargetId(messageId);
    setScrollRequestKey((current) => current + 1);
  }, []);

  const openComposerEdit = useCallback(
    (message: MessageItem) => {
      if (!canEditMessage(message, currentUserId)) {
        return;
      }

      composerDraftBackupRef.current = draft;
      setEditPendingAttachments((pending) => {
        revokePendingAttachments(pending);
        return [];
      });
      setEditKeptMedia(filterEditableMessageMedia(message));
      setComposerEditMessage(message);
      setReplyingToMessage(null);
      onDraftChange(message.content);
      composerRef.current?.focusComposer();
    },
    [currentUserId, draft, onDraftChange],
  );

  const cancelComposerEdit = useCallback(() => {
    setComposerEditMessage(null);
    setComposerEditSaving(false);
    setEditKeptMedia([]);
    setEditPendingAttachments((pending) => {
      revokePendingAttachments(pending);
      return [];
    });
    onDraftChange(composerDraftBackupRef.current);
    composerDraftBackupRef.current = '';
  }, [onDraftChange]);

  const saveComposerEdit = useCallback(async () => {
    if (!composerEditMessage || composerEditSaving) {
      return;
    }

    const nextContent = draft.trim();
    const addedFile = editPendingAttachments[0]?.file ?? null;

    if (!messageEditHasChanges(composerEditMessage, nextContent, editKeptMedia, addedFile)) {
      cancelComposerEdit();
      return;
    }

    if (!nextContent && editKeptMedia.length === 0 && !addedFile) {
      toast.error('Message cannot be empty.');
      return;
    }

    setComposerEditSaving(true);

    try {
      const result = await onEditMessage(composerEditMessage.id, nextContent, {
        keptMedia: editKeptMedia,
        addedFile,
      });

      if (result === true) {
        cancelComposerEdit();
        onDraftChange('');
        return;
      }

      if (result !== false) {
        cancelComposerEdit();
        onDraftChange('');
      }
    } finally {
      setComposerEditSaving(false);
    }
  }, [
    cancelComposerEdit,
    composerEditMessage,
    composerEditSaving,
    draft,
    editKeptMedia,
    editPendingAttachments,
    onDraftChange,
    onEditMessage,
    toast,
  ]);

  const editCanSave = composerEditMessage
    ? messageEditHasChanges(
        composerEditMessage,
        draft.trim(),
        editKeptMedia,
        editPendingAttachments[0]?.file ?? null,
      )
    : false;

  const queueEditAttachmentFiles = useCallback((files: File[]) => {
    if (files.length === 0) {
      return;
    }

    setEditPendingAttachments((pending) => {
      revokePendingAttachments(pending);
      return [buildPendingAttachment(files[files.length - 1]!)];
    });
  }, []);

  const editLastMessage = useCallback(() => {
    const candidate = findLastEditableOwnMessage(messages, currentUserId);

    if (candidate) {
      openComposerEdit(candidate);
    }
  }, [currentUserId, messages, openComposerEdit]);

  useEffect(() => {
    onBindSearchShortcut?.(() => {
      setSearchOpen(true);
    });
  }, [onBindSearchShortcut]);

  const jumpToMessage = useCallback((messageId: string) => {
    setHighlightedMessageIds((current) => [...new Set([...current, messageId])]);
    scrollToMessageInThread(messageId);
  }, [scrollToMessageInThread]);

  const navigateSearchMatch = useCallback(
    (delta: number) => {
      const ids = searchMatchIdsRef.current;

      if (ids.length === 0) {
        return;
      }

      setSearchActiveMatchIndex((current) => {
        const next = (current + delta + ids.length) % ids.length;
        const messageId = ids[next];

        if (messageId) {
          scrollToMessageInThread(messageId);
        }

        return next;
      });
    },
    [scrollToMessageInThread],
  );

  const focusThreadScrollSignature = useMemo(() => {
    if (!focusMessageId) {
      return '';
    }

    if (!messages.some((message) => message.id === focusMessageId)) {
      return '';
    }

    const firstId = messages[0]?.id ?? '';
    const lastId = messages[messages.length - 1]?.id ?? '';
    return `${focusMessageId}:${messages.length}:${firstId}:${lastId}`;
  }, [focusMessageId, messages]);

  useEffect(() => {
    if (!focusThreadScrollSignature) {
      return;
    }

    if (loading && messages.length === 0) {
      return;
    }

    jumpToMessage(focusMessageId!);
  }, [focusMessageId, focusThreadScrollSignature, jumpToMessage, loading, messages.length]);

  const handlePinnedBannerJump = () => {
    if (!featuredPinnedMessage) {
      return;
    }

    jumpToMessage(featuredPinnedMessage.id);
  };

  const handlePinnedBannerPrev = () => {
    if (pinnedMessages.length < 2) {
      return;
    }

    setPinnedBannerIndex((current) => (current - 1 + pinnedMessages.length) % pinnedMessages.length);
  };

  const handlePinnedBannerNext = () => {
    if (pinnedMessages.length < 2) {
      return;
    }

    setPinnedBannerIndex((current) => (current + 1) % pinnedMessages.length);
  };

  const handleToggleFavorite = async () => {
    if (onTogglePin) {
      setMenuOpen(false);
      onTogglePin(conversation.id, conversation.isPinned);
      return;
    }

    setMenuBusy(true);
    const nextFavorite = !conversation.isPinned;
    const result = await setConversationFavorite(conversation.id, nextFavorite);
    setMenuBusy(false);
    setMenuOpen(false);

    if (!result.ok) {
      if (onUnauthorized(result.status)) return;
      toast.error(result.error);
      return;
    }

    toast.success(result.data.favorite ? 'Chat pinned.' : 'Chat unpinned.');
    onConversationUpdated?.();
  };

  const handleSnooze = async (duration: string) => {
    const next = duration !== 'off';
    setNotificationsSnoozed(next);
    onNotificationsSnoozedChange?.(next);
    setMenuBusy(true);
    const result = await updateConversationNotificationSettings(
      conversation.id,
      buildConversationSnoozePayload(duration),
    );
    setMenuBusy(false);
    setMenuOpen(false);
    setSnoozeMenuOpen(false);

    if (!result.ok) {
      setNotificationsSnoozed(!next);
      onNotificationsSnoozedChange?.(!next);
      if (onUnauthorized(result.status)) return;
      toast.error(result.error);
      return;
    }

    toast.success(
      next
        ? formatConversationSnoozeUntil(
            duration === 'forever' ? null : (buildConversationSnoozePayload(duration).snoozedUntil as string | null),
            duration === 'forever',
          )
        : 'Notifications enabled for this chat.',
    );
  };

  const handleMarkUnread = async () => {
    setMenuBusy(true);
    const result = await markConversationUnread(conversation.id);
    setMenuBusy(false);
    setMenuOpen(false);

    if (!result.ok) {
      if (onUnauthorized(result.status)) return;
      toast.error(result.error);
      return;
    }

    toast.success('Marked as unread.');
    onConversationUpdated?.();
  };

  const handleClearHistory = async () => {
    setMenuOpen(false);
    const confirmed = await confirm({
      title: 'Clear chat history',
      message: `Clear all messages in "${conversation.title}"?`,
      confirmLabel: 'Clear history',
      tone: 'danger',
    });

    if (!confirmed) return;

    setMenuBusy(true);
    const result = await clearConversationHistory(conversation.id);
    setMenuBusy(false);

    if (!result.ok) {
      if (onUnauthorized(result.status)) return;
      toast.error(result.error);
      return;
    }

    toast.success('Chat history cleared.');
    onHistoryCleared?.(conversation.id);
  };

  const handleDeleteConversation = async () => {
    setMenuOpen(false);
    const isDirectChat = conversation.kind === 'direct' || conversation.isSelf;
    const isGroupChat = conversation.kind === 'group';

    const confirmed = await confirm({
      title: isDirectChat ? 'Remove chat' : 'Delete conversation',
      message: isDirectChat
        ? `Remove "${conversation.title}" from your chat list? Messages will be cleared on your device only. You can message them again anytime.`
        : isGroupChat
          ? `Delete or leave "${conversation.title}"? Admins can delete the group for everyone; otherwise you will leave the group.`
          : `Delete "${conversation.title}"? This cannot be undone.`,
      confirmLabel: isDirectChat ? 'Remove' : 'Delete',
      tone: 'danger',
    });

    if (!confirmed) return;

    setMenuBusy(true);

    let result = await (async () => {
      if (isDirectChat) {
        return clearConversationHistory(conversation.id);
      }

      const deleteResult = await deleteConversation(conversation.id);
      if (deleteResult.ok) {
        return deleteResult;
      }

      if (isGroupChat) {
        const leaveResult = await leaveConversation(conversation.id, false);
        if (leaveResult.ok) {
          return leaveResult;
        }

        if (deleteResult.error) {
          return deleteResult;
        }
        return leaveResult;
      }

      return deleteResult;
    })();

    setMenuBusy(false);

    if (!result.ok) {
      if (onUnauthorized(result.status)) return;
      toast.error(result.error);
      return;
    }

    toast.success(isDirectChat ? 'Chat removed.' : 'Conversation deleted.');
    onConversationDeleted?.(conversation.id);
    if (!isDirectChat) {
      onConversationUpdated?.();
    }
  };

  const handleScheduleEvent = () => {
    setMenuOpen(false);
    if (onOpenCalendar) {
      onOpenCalendar();
      return;
    }
    toast.info('Open Calendar from the left sidebar to schedule events.');
  };

  useEffect(() => {
    if (!searchOpen) {
      return;
    }

    const validation = validateSearchInput(searchQuery);

    if (!validation.ok) {
      setSearchError(validation.error);
      setHighlightedMessageIds([]);
      searchMatchIdsRef.current = [];
      setSearchActiveMatchIndex(0);
      setSearchResultCount(0);
      return;
    }

    if (!validation.value) {
      setSearchError('');
      setHighlightedMessageIds([]);
      searchMatchIdsRef.current = [];
      setSearchActiveMatchIndex(0);
      setSearchResultCount(0);
      return;
    }

    setSearchError('');
    setSearchLoading(true);

    const timer = window.setTimeout(() => {
      void loadMessageSearch(conversation.id, validation.value).then((response) => {
        setSearchLoading(false);

        if (!response.ok) {
          if (onUnauthorized(response.status)) {
            return;
          }

          setSearchError(response.error);
          setHighlightedMessageIds([]);
          searchMatchIdsRef.current = [];
          setSearchActiveMatchIndex(0);
          setSearchResultCount(0);
          return;
        }

        const matchIds = response.data.hits.map((hit) => hit.messageId);
        searchMatchIdsRef.current = matchIds;
        setSearchResultCount(response.data.count);
        setHighlightedMessageIds(matchIds);
        setSearchActiveMatchIndex(0);

        if (matchIds[0]) {
          scrollToMessageInThread(matchIds[0]);
        }
      });
    }, 300);

    return () => window.clearTimeout(timer);
  }, [conversation.id, onUnauthorized, scrollToMessageInThread, searchOpen, searchQuery]);

  const closeSearch = () => {
    setSearchOpen(false);
    setSearchQuery('');
    setSearchError('');
    setHighlightedMessageIds([]);
    searchMatchIdsRef.current = [];
    setSearchActiveMatchIndex(0);
    setSearchResultCount(0);
  };

  const canCallDirect = isDirectContact;
  const canCallHub = conversation.kind === 'hub';
  const isHubPanel = conversation.kind === 'hub' || Boolean(hubDetails);
  const isGroupPanel = !isHubPanel && !isDirectContact;

  const openInfoPanel = () => {
    if (conversation.isSelf) {
      return;
    }

    if (isDirectContact || isHubPanel || isGroupPanel) {
      setSettingsOpen(true);
    }
  };

  return (
    <div className="flex h-full w-full flex-row overflow-hidden">
      <div ref={attachmentOverlayRootRef} className="flex h-full flex-1 min-h-0 min-w-0 flex-col bg-app-chat-bg relative">
        <header className="flex items-center justify-between border-b border-app-border/80 bg-app-chat-bg/95 backdrop-blur-md px-6 py-3 z-20">
        <div
          className="group min-w-0 cursor-pointer text-left transition-opacity hover:opacity-90"
          onClick={openInfoPanel}
        >
          <div className="flex items-center gap-2">
            <h2 className="truncate text-base font-bold tracking-tight text-app-text group-hover:text-accent-soft transition-colors">{title}</h2>
          </div>
          {conversation.isSelf ? (
            <p className="truncate text-xs font-medium text-app-muted mt-0.5">{subtitle}</p>
          ) : (
            <>
              {subtitle ? (
                <p className="truncate text-xs font-medium text-app-muted mt-0.5">{subtitle}</p>
              ) : null}
              {statusMessageLine ? (
                <p
                  className="truncate text-xs text-app-muted mt-0.5 line-clamp-1"
                  title={statusMessageLine}
                >
                  {statusMessageLine}
                </p>
              ) : null}
            </>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {aiReplyLoadingMessageId ? (
            <div
              className="mr-1 flex items-center gap-2 text-sm text-app-muted"
              role="status"
              aria-live="polite"
            >
              <FiRefreshCw className="animate-spin text-accent" aria-hidden />
              <span>Generating AI reply…</span>
            </div>
          ) : null}
          <button
            type="button"
            aria-label="Search in conversation"
            aria-pressed={searchOpen}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-all duration-200 active:scale-95 ${
              searchOpen
                ? 'bg-accent/20 text-accent-soft ring-1 ring-accent/30'
                : 'text-app-muted hover:bg-app-chat-hover hover:text-app-text'
            }`}
            onClick={() => {
              if (searchOpen) {
                closeSearch();
                return;
              }

              setSearchOpen(true);
            }}
          >
            <SearchIcon className="h-4 w-4" />
          </button>
          {canCallDirect || canCallHub ? (
            <>
              <button
                type="button"
                aria-label={canCallHub ? 'Start voice meeting' : 'Start voice call'}
                disabled={callBusy || peerBlockedByCurrentUser || peerBlockedViewer}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-app-muted transition-all duration-200 hover:bg-app-chat-hover hover:text-app-text active:scale-95 disabled:opacity-40"
                onClick={() => onStartVoiceCall?.()}
              >
                <FiPhone className="text-base" />
              </button>
              <button
                type="button"
                aria-label={canCallHub ? 'Start video meeting' : 'Start video call'}
                disabled={callBusy || peerBlockedByCurrentUser || peerBlockedViewer}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-app-muted transition-all duration-200 hover:bg-app-chat-hover hover:text-app-text active:scale-95 disabled:opacity-40"
                onClick={() => onStartVideoCall?.()}
              >
                <FiVideo className="text-base" />
              </button>
            </>
          ) : null}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label="Conversation options"
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-all duration-200 active:scale-95 ${
                menuOpen
                  ? 'bg-accent/15 text-accent dark:text-accent-soft'
                  : 'text-app-muted hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-app-text'
              }`}
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <FiMoreVertical className="text-base" />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-full z-[120] mt-2 w-60 overflow-hidden rounded-2xl border border-app-border/80 bg-app-surface shadow-[0_20px_50px_-12px_rgba(0,0,0,0.45)] ring-1 ring-black/[0.06] animate-pop-in origin-top-right dark:border-white/10 dark:bg-[#18181c] dark:ring-white/10 dark:shadow-black/70">
                <div
                  className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/25 via-white/5 to-transparent dark:from-white/[0.08] dark:via-white/[0.02]"
                  aria-hidden="true"
                />
                <div className="pointer-events-none absolute inset-0 backdrop-blur-2xl backdrop-saturate-150" aria-hidden="true" />
                <div className="relative p-1.5">
                <button
                  type="button"
                  disabled={menuBusy}
                  onClick={() => {
                    void handleToggleFavorite();
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-left text-xs font-medium text-app-text hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-accent dark:hover:text-accent-soft transition-colors disabled:opacity-50"
                >
                  <span className="flex items-center gap-2">
                    <FiMapPin className="shrink-0 text-sm text-app-muted" strokeWidth={1.75} aria-hidden="true" />
                    {conversation.isPinned ? 'Unpin chat' : 'Pin chat'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={menuBusy}
                  onClick={() => {
                    setMenuOpen(false);
                    setPinnedPanelOpen(true);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-left text-xs font-medium text-app-text hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-accent dark:hover:text-accent-soft transition-colors disabled:opacity-50"
                >
                  <span className="flex items-center gap-2">
                    <FiBookmark className="shrink-0 text-sm text-app-muted" strokeWidth={1.75} aria-hidden="true" />
                    Pinned messages
                  </span>
                  <span className="text-app-muted">{pinnedMessages.length > 0 ? pinnedMessages.length : '›'}</span>
                </button>
                {onSummarizeUnread ? (
                  <button
                    type="button"
                    disabled={menuBusy}
                    onClick={() => {
                      setMenuOpen(false);
                      onSummarizeUnread();
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-left text-xs font-medium text-app-text hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-accent dark:hover:text-accent-soft transition-colors disabled:opacity-50"
                  >
                    <span className="flex items-center gap-2">
                      <SparkleIcon className="h-4 w-4 shrink-0 text-app-muted" />
                      Summarize unread / recent
                    </span>
                  </button>
                ) : null}
                {notificationsSnoozed ? (
                  <button
                    type="button"
                    disabled={menuBusy}
                    onClick={() => {
                      void handleSnooze('off');
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-left text-xs font-medium text-app-text hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-accent dark:hover:text-accent-soft transition-colors disabled:opacity-50"
                  >
                    <span className="flex items-center gap-2">
                      <FiBell className="shrink-0 text-sm text-app-muted" strokeWidth={1.75} aria-hidden="true" />
                      Enable notifications
                    </span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={menuBusy}
                      onClick={() => setSnoozeMenuOpen((open) => !open)}
                      className="flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-left text-xs font-medium text-app-text hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-accent dark:hover:text-accent-soft transition-colors disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2">
                        <FiBellOff className="shrink-0 text-sm text-app-muted" strokeWidth={1.75} aria-hidden="true" />
                        Snooze notifications
                      </span>
                      <span className="text-app-muted">{snoozeMenuOpen ? '⌃' : '›'}</span>
                    </button>
                    {snoozeMenuOpen
                      ? CONVERSATION_SNOOZE_OPTIONS.map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            disabled={menuBusy}
                            onClick={() => {
                              void handleSnooze(option.value);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-7 py-1.5 text-left text-xs text-app-muted hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-app-text transition-colors disabled:opacity-50"
                          >
                            <FiClock className="shrink-0 text-[13px] opacity-70" strokeWidth={1.75} aria-hidden="true" />
                            {option.label}
                          </button>
                        ))
                      : null}
                  </>
                )}
                {isGroupConversation ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      openInfoPanel();
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-left text-xs font-medium text-app-text hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-accent dark:hover:text-accent-soft transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <FiUsers className="shrink-0 text-sm text-app-muted" strokeWidth={1.75} aria-hidden="true" />
                      Members
                    </span>
                    <span className="text-app-muted">›</span>
                  </button>
                ) : null}
                <div className="my-1 h-px bg-app-border/70" role="separator" />
                <button
                  type="button"
                  disabled={menuBusy}
                  onClick={() => {
                    void handleMarkUnread();
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-left text-xs font-medium text-app-text hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-accent dark:hover:text-accent-soft transition-colors disabled:opacity-50"
                >
                  <span className="flex items-center gap-2">
                    <FiMail className="shrink-0 text-sm text-app-muted" strokeWidth={1.75} aria-hidden="true" />
                    Mark as unread
                  </span>
                </button>
                <button
                  type="button"
                  disabled={menuBusy}
                  onClick={() => {
                    void handleClearHistory();
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-left text-xs font-medium text-app-text hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-accent dark:hover:text-accent-soft transition-colors disabled:opacity-50"
                >
                  <span className="flex items-center gap-2">
                    <FiTrash2 className="shrink-0 text-sm text-app-muted" strokeWidth={1.75} aria-hidden="true" />
                    Clear history
                  </span>
                </button>
                {isGroupConversation ? (
                  <button
                    type="button"
                    disabled={menuBusy}
                    onClick={handleScheduleEvent}
                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-left text-xs font-medium text-app-text hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-accent dark:hover:text-accent-soft transition-colors disabled:opacity-50"
                  >
                    <span className="flex items-center gap-2">
                      <FiCalendar className="shrink-0 text-sm text-app-muted" strokeWidth={1.75} aria-hidden="true" />
                      Schedule event
                    </span>
                  </button>
                ) : null}
                {conversation.kind !== 'hub' ? (
                  <button
                    type="button"
                    disabled={menuBusy}
                    onClick={() => {
                      void handleDeleteConversation();
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-left text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors disabled:opacity-50"
                  >
                    <span className="flex items-center gap-2">
                      <FiTrash2 className="shrink-0 text-sm" strokeWidth={1.75} aria-hidden="true" />
                      Delete conversation
                    </span>
                  </button>
                ) : null}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {searchOpen ? (
        <InConversationSearchBar
          value={searchQuery}
          error={searchError}
          resultCount={searchLoading ? 0 : searchResultCount}
          activeMatchIndex={searchActiveMatchIndex}
          onChange={setSearchQuery}
          onClose={closeSearch}
          onPreviousMatch={() => navigateSearchMatch(-1)}
          onNextMatch={() => navigateSearchMatch(1)}
        />
      ) : null}

      {!pinnedBannerDismissed && featuredPinnedMessage ? (
        <PinnedMessageBanner
          message={featuredPinnedMessage}
          pinnedCount={pinnedMessages.length}
          pinnedIndex={pinnedBannerIndex % pinnedMessages.length}
          onJump={handlePinnedBannerJump}
          onPrev={handlePinnedBannerPrev}
          onNext={handlePinnedBannerNext}
          onOpenAll={() => setPinnedPanelOpen(true)}
          onUnpin={() => onPinMessage(featuredPinnedMessage.id, true)}
        />
      ) : null}

      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {typingParticipants.length > 0 && !threadStickToBottom ? (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-20 z-30 flex justify-start px-6"
          aria-live="polite"
        >
          <ChatTypingIndicator participants={typingParticipants} className="py-0" />
        </div>
      ) : null}
      <MessageList
        messages={mainChatMessages}
        loading={loading}
        threadSyncing={threadSyncing}
        error={error}
        highlightTerm={searchOpen && searchQuery.trim() ? searchQuery : ''}
        highlightedMessageIds={highlightedMessageIds}
        scrollToMessageId={bannerScrollTargetId}
        pendingScrollToMessageId={bannerScrollTargetId}
        scrollRequestKey={scrollRequestKey}
        scrollRestoreKey={scrollRestoreKey}
        initialScrollSnapshot={initialScrollSnapshot}
        onSaveScrollPosition={onSaveScrollPosition}
        hasMoreOlder={hasMoreOlder}
        loadingOlder={loadingOlder}
        onLoadOlder={onLoadOlder}
        unreadAnchorMessageId={unreadAnchorMessageId}
        onJumpToMessage={jumpToMessage}
        onScrollToMessageComplete={(messageId) => {
          setBannerScrollTargetId(null);
          if (messageId) {
            if (messageId === focusMessageId) {
              onFocusMessageHandled?.();
            }
            const timeoutId = window.setTimeout(() => {
              setHighlightedMessageIds((current) => current.filter((id) => id !== messageId));
              highlightTimeoutsRef.current = highlightTimeoutsRef.current.filter((id) => id !== timeoutId);
            }, 5500);
            highlightTimeoutsRef.current.push(timeoutId);
          }
        }}
        currentUserId={currentUserId}
        onAddReaction={onAddReaction}
        onRetryMessage={onRetryMessage}
        onReplyMessage={(messageId) => {
          const message = messages.find((m) => m.id === messageId);
          if (message) {
            setReplyingToMessage(message);
          }
        }}
        onAiReplyMessage={(messageId) => {
          void handleAiReplyMessage(messageId);
        }}
        aiReplyLoadingMessageId={aiReplyLoadingMessageId}
        threadsEnabled={threadsEnabled}
        onReplyInThread={(messageId) => {
          if (!threadsEnabled) {
            return;
          }

          setThreadRootMessage(threadRootMessage?.id === messageId ? null : messages.find((m) => m.id === messageId) || null);
        }}
        onOpenComposerEdit={openComposerEdit}
        onEditMessage={onEditMessage}
        onDeleteMessage={onDeleteMessage}
        sendProgressByMessageId={sendProgressByMessageId}
        pollVotingMessageId={pollVotingMessageId}
        onForwardMessage={setForwardMessageId}
        onPinMessage={onPinMessage}
        onSaveMessage={onSaveMessage}
        onUnsaveMessage={onUnsaveMessage}
        savedMessageIds={savedMessageIds}
        expandedThreadMessageId={threadRootMessage?.id}
        onSendThreadMessage={async (content, threadRootId) => {
          if (!currentUserId) {
            return { ok: false as const, error: 'Not signed in.' };
          }

          const result = await sendThreadTextReply({
            conversationId: conversation.id,
            threadRootId,
            content,
            author: {
              userId: currentUserId,
              displayName: currentUserDisplayName,
              initials: currentUserInitials,
            },
          });

          if (!result.ok) {
            return { ok: false as const, error: result.error };
          }

          onThreadMessagesRegistered?.();
          return { ok: true as const, message: result.message };
        }}
        onProfileImageClick={onProfileImageClick}
        conversationId={conversation.id}
        conversationDetails={conversationDetails ?? hubDetails ?? null}
        conversationKind={conversation.kind}
        hideIncomingSenderMeta={
          conversation.kind === 'direct' ||
          (Boolean(conversation.peerUserId) && conversation.kind !== 'hub')
        }
        onVotePoll={onVotePoll}
        showReactionAuthors={conversation.kind === 'hub'}
        peerBlockedByCurrentUser={peerBlockedByCurrentUser}
        onViewCalendarEvent={onOpenCalendarEvent}
        memberProfilePopupEnabled={isGroupConversation}
        onOpenMemberProfile={
          isGroupConversation && onOpenMemberProfile ? onOpenMemberProfile : undefined
        }
        typingParticipants={typingParticipants}
        suppressTypingIndicator
        onAtBottomChange={setThreadStickToBottom}
      />
      </div>

      <input
        ref={composerEditFileInputRef}
        type="file"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) {
            queueEditAttachmentFiles([file]);
          }
        }}
      />

      {composerEditMessage ? (
        <MessageEditAttachments
          existing={editKeptMedia}
          pending={editPendingAttachments}
          disabled={composerEditSaving}
          onRemoveExisting={(index) => {
            setEditKeptMedia((current) => current.filter((_, itemIndex) => itemIndex !== index));
          }}
          onRemovePending={(index) => {
            setEditPendingAttachments((current) => {
              const next = current.filter((_, itemIndex) => itemIndex !== index);
              const removed = current[index];
              if (removed) {
                revokePendingAttachments([removed]);
              }
              return next;
            });
          }}
          onAddFiles={() => composerEditFileInputRef.current?.click()}
        />
      ) : null}

      {showComposerSuggestionBar ? (
        <ComposerSuggestionBar
          typingParticipants={threadStickToBottom ? typingParticipants : []}
          suggestions={showFlexAiSuggestionRow ? flexAiSuggestions.suggestions : []}
          loading={showFlexAiSuggestionRow ? flexAiSuggestions.loading : false}
          refreshing={flexAiSuggestions.refreshing}
          onRefreshSuggestions={
            showFlexAiSuggestionRow ? flexAiSuggestions.refresh : undefined
          }
          sendingText={sendingSuggestionText}
          sendDisabled={Boolean(sendingSuggestionText)}
          onSelectSuggestion={(text) => {
            const trimmed = text.trim();
            if (!trimmed) {
              return;
            }
            setSendingSuggestionText(trimmed);
            // Quick suggestion chips are normal messages, not quoted replies.
            onSend(undefined, trimmed);
            window.setTimeout(() => setSendingSuggestionText(null), 800);
          }}
        />
      ) : null}

      <MessageInput
        ref={composerRef}
        attachmentOverlayRootRef={attachmentOverlayRootRef}
        value={draft}
        disabled={composerInputDisabled}
        isSending={isSending}
        error={draftError}
        conversationId={conversation.id}
        mentionsEnabled={isGroupConversation}
        currentUserId={currentUserId}
        replyingToMessage={replyingToMessage}
        aiReplyGenerating={Boolean(aiReplyLoadingMessageId)}
        onCancelReply={() => {
          setReplyingToMessage(null);
          setAiReplyLoadingMessageId(null);
        }}
        onChange={onDraftChange}
        onComposerBlur={onComposerBlur}
        editingMessage={composerEditMessage}
        editSaving={composerEditSaving}
        editCanSave={editCanSave}
        onCancelComposerEdit={cancelComposerEdit}
        onSaveComposerEdit={saveComposerEdit}
        onEditLastMessage={editLastMessage}
        onEditAttachFiles={queueEditAttachmentFiles}
        onSend={() => {
          if (composerEditMessage) {
            void saveComposerEdit();
            return;
          }

          onSend(replyingToMessage?.id);
          setReplyingToMessage(null);
        }}
        onPollCreated={() => {
          onConversationUpdated?.();
        }}
        onSendMedia={
          onSendMedia
            ? (item, kind) => {
                onSendMedia(item, kind, replyingToMessage?.id);
                setReplyingToMessage(null);
              }
            : undefined
        }
        onSendFile={
          composerEditMessage
            ? (file) => {
                queueEditAttachmentFiles([file]);
              }
            : onSendFile
              ? (file, caption) => {
                  onSendFile(file, caption, replyingToMessage?.id);
                  setReplyingToMessage(null);
                }
              : undefined
        }
        onSendFiles={
          composerEditMessage || !onSendFiles
            ? undefined
            : (files, caption) => {
                onSendFiles(files, caption, replyingToMessage?.id);
                setReplyingToMessage(null);
              }
        }
        onSendVoice={
          onSendVoice
            ? (file, caption) => {
                onSendVoice(file, caption, replyingToMessage?.id);
                setReplyingToMessage(null);
              }
            : undefined
        }
        onScheduled={() => {
          onConversationUpdated?.();
        }}
        onUnauthorized={onUnauthorized}
        onOpenFlexAi={onOpenFlexAi}
      />

        <ForwardMessageModal
          open={Boolean(forwardMessageId)}
          conversations={conversations}
          currentConversationId={conversation.id}
          loading={forwardLoading}
          error={forwardError}
          onClose={() => {
            if (forwardLoading) {
              return;
            }

            setForwardMessageId(null);
            setForwardError('');
          }}
          onForward={(targetConversationIds) => {
            if (!forwardMessageId || forwardLoading) {
              return;
            }

            setForwardLoading(true);
            setForwardError('');

            void onForwardMessage(forwardMessageId, targetConversationIds).then((error) => {
              setForwardLoading(false);

              if (!error) {
                setForwardMessageId(null);
                setForwardError('');
                return;
              }

              setForwardError(error);
            });
          }}
        />
      </div>
      {pinnedPanelOpen ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-6">
          <div className="w-full max-w-md rounded-2xl border border-app-border bg-app-surface p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold text-app-text">Pinned messages</h3>
              <button
                type="button"
                className="text-sm text-app-muted hover:text-app-text"
                onClick={() => setPinnedPanelOpen(false)}
              >
                Close
              </button>
            </div>
            {pinnedMessages.length === 0 ? (
              <p className="text-sm text-app-muted">No pinned messages in this chat yet.</p>
            ) : (
              <div className="max-h-80 space-y-2 overflow-y-auto">
                {pinnedMessages.map((message) => (
                  <div
                    key={message.id}
                    className="flex w-full items-start gap-3 rounded-xl bg-app-chat-panel px-3 py-2.5 shadow-sm"
                  >
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-start gap-3 text-left transition-colors hover:opacity-80"
                      onClick={() => {
                        setPinnedPanelOpen(false);
                        setPinnedBannerDismissed(false);
                        jumpToMessage(message.id);
                      }}
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/10">
                        <PinIcon size={14} className="text-accent" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-accent">
                          {message.senderName || 'Pinned message'}
                        </p>
                        <p className="mt-0.5 truncate text-sm text-app-text">
                          {formatMessagePreview(message) || 'Attachment'}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label="Unpin message"
                      className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-app-muted transition-colors hover:bg-app-chat-hover hover:text-app-text"
                      onClick={() => {
                        onPinMessage(message.id, true);
                        if (pinnedMessages.length <= 1) {
                          setPinnedPanelOpen(false);
                        }
                      }}
                    >
                      Unpin
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
      {settingsOpen && isDirectContact && conversation.peerUserId ? (
        <ContactInfoPanel
          conversation={conversation}
          peerUserId={conversation.peerUserId}
          pinnedCount={pinnedMessages.length}
          pinnedMessages={pinnedMessages}
          onJumpToMessage={jumpToMessage}
          notificationsSnoozed={notificationsSnoozed}
          canCall={canCallDirect}
          callBusy={callBusy}
          onClose={() => setSettingsOpen(false)}
          onStartVoiceCall={onStartVoiceCall}
          onStartVideoCall={onStartVideoCall}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenPinned={() => setPinnedPanelOpen(true)}
          onTogglePinChat={() => {
            void handleToggleFavorite();
          }}
          onMarkUnread={() => {
            void handleMarkUnread();
          }}
          onClearHistory={() => {
            void handleClearHistory();
          }}
          onScheduleEvent={handleScheduleEvent}
          onSnooze={(duration) => {
            void handleSnooze(duration);
          }}
          snoozeOptions={CONVERSATION_SNOOZE_OPTIONS}
          onBlockedUsersChanged={onBlockedUsersChanged}
          peerIsBlocked={
            conversation.peerUserId ? blockedUserIds?.has(conversation.peerUserId) === true : false
          }
          peerBlockedViewer={peerBlockedViewer}
          presenceByUserId={presenceByUserId}
          viewerUserId={currentUserId}
          viewerSharePresence={viewerSharePresence}
          onRefreshPeerPresence={onRefreshPeerPresence}
          onFocusComposer={() => composerRef.current?.focusComposer()}
          onProfileImageClick={onProfileImageClick}
        />
      ) : null}
      {settingsOpen && isHubPanel ? (
        <GroupSidebar
          conversation={conversation}
          hubDetails={hubDetails}
          currentUserId={currentUserId}
          blockedUserIds={blockedUserIds}
          blockedByPeerIds={blockedByPeerIds}
          callBusy={callBusy}
          onClose={() => setSettingsOpen(false)}
          onConversationUpdated={() => {
            onConversationUpdated?.();
          }}
          onNotificationsSnoozedChange={onNotificationsSnoozedChange}
          onHubDeleted={() => {
            onHubDeleted?.();
          }}
          onMessageMember={onMessageHubMember}
          onVoiceCallMember={onVoiceCallHubMember}
          onVideoCallMember={onVideoCallHubMember}
        />
      ) : null}
      {settingsOpen && isGroupPanel ? (
        <GroupMembersPanel
          conversation={conversation}
          conversationDetails={conversationDetails}
          currentUserId={currentUserId}
          onClose={() => setSettingsOpen(false)}
          onConversationUpdated={() => {
            onConversationUpdated?.();
          }}
        />
      ) : null}
      {threadsEnabled && threadRootMessage ? (
        <ThreadSidebar
          conversationId={conversation.id}
          rootMessage={threadRootMessage}
          currentUserId={currentUserId}
          mentionsEnabled={isGroupConversation}
          onClose={() => setThreadRootMessage(null)}
          onSendThreadMessage={async (content, threadRootId, replyToId) => {
            if (!currentUserId) {
              return { ok: false as const, error: 'Not signed in.' };
            }

            const result = await sendThreadTextReply({
              conversationId: conversation.id,
              threadRootId,
              content,
              replyToId,
              author: {
                userId: currentUserId,
                displayName: currentUserDisplayName,
                initials: currentUserInitials,
              },
            });

            if (!result.ok) {
              return { ok: false as const, error: result.error };
            }

            onThreadMessagesRegistered?.();
            return { ok: true as const, message: result.message };
          }}
          onSendMedia={onSendMedia}
          onSendFile={onSendFile}
          onSendVoice={onSendVoice}
          onUnauthorized={onUnauthorized}
          onOpenFlexAi={onOpenFlexAi}
          onThreadReplySent={onThreadReplySent}
          onThreadMessagesRegistered={onThreadMessagesRegistered}
        />
      ) : null}
    </div>
  );
}

export const ConversationThread = memo(ConversationThreadComponent, areConversationThreadPropsEqual);

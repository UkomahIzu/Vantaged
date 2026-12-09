import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { fontStyle, useOwnerMobile } from '../context/OwnerMobileContext';
import type {
  BackendOwnerStage,
  BackendOwnerTranche,
  BackendProjectRequest,
} from '@/lib/vantagedApi';
import type { OwnerFolderProjectItem } from '../data/ownerDashboardData';

type ActiveTab = 'stages' | 'chat' | 'escrow' | 'issues';

function formatNaira(amount: number): string {
  return `₦${Math.round(amount || 0).toLocaleString('en-NG')}`;
}

export function OwnerProjectWorkspaceModal({
  visible,
  mode,
  project,
  planBrief,
  onClose,
}: {
  visible: boolean;
  mode: 'project' | 'plan';
  project: OwnerFolderProjectItem | null;
  planBrief?: BackendProjectRequest | null;
  onClose: () => void;
}) {
  const {
    palette,
    isDemoMode,
    projectState,
    liveConversations,
    approveProjectStage,
    requestProjectStageFix,
    addProjectStageComment,
    respondToChangeRequest,
    depositProjectEscrow,
    sendChatMessage,
    acceptProposedPlan,
    sendPlanNegotiationMessage,
    refreshAllData,
  } = useOwnerMobile();

  const [tab, setTab] = useState<ActiveTab>('stages');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Stage actions
  const [fixStageId, setFixStageId] = useState<string | null>(null);
  const [fixNote, setFixNote] = useState('');
  const [commentStageId, setCommentStageId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');

  // Chat draft
  const [chatDraft, setChatDraft] = useState('');
  const chatScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  // Escrow deposit quick form
  const [depositInput, setDepositInput] = useState('15000000');

  // Plan negotiation draft
  const [planNoteDraft, setPlanNoteDraft] = useState('');

  const showBanner = (tone: 'ok' | 'err', text: string) => {
    setBanner({ tone, text });
    setTimeout(() => setBanner(null), 4000);
  };

  const projectId = project?.id || '';

  const stages: BackendOwnerStage[] = useMemo(() => {
    if (!projectId) return [];
    const list = projectState[`vantaged_stages_${projectId}`];
    return Array.isArray(list) ? list : [];
  }, [projectState, projectId]);

  const tranches: BackendOwnerTranche[] = useMemo(() => {
    if (!projectId) return [];
    const list = projectState[`vantaged_tranches_${projectId}`];
    return Array.isArray(list) ? list : [];
  }, [projectState, projectId]);

  const disputes: any[] = useMemo(() => {
    if (!projectId) return [];
    const list = projectState[`vantaged_disputes_${projectId}`];
    return Array.isArray(list) ? list : [];
  }, [projectState, projectId]);

  const changeRequests: any[] = useMemo(() => {
    if (!projectId) return [];
    const list = projectState[`vantaged_cr_${projectId}`];
    return Array.isArray(list) ? list : [];
  }, [projectState, projectId]);

  const conversation = useMemo(
    () => liveConversations.find((c) => c.projectId === projectId) || null,
    [liveConversations, projectId]
  );

  if (!visible || !project) return null;

  const handleApproveStage = async (stage: BackendOwnerStage) => {
    if (isDemoMode) {
      showBanner('ok', `Demo preview: Stage ${stage.stageNumber} approved.`);
      return;
    }
    setBusyKey(`approve-${stage.id}`);
    try {
      const res = await approveProjectStage(projectId, stage.id);
      if (res.ok) {
        showBanner(
          'ok',
          `Stage ${stage.stageNumber} approved! Payment released to ${project.contractor.name} for 3-day receipt confirmation.`
        );
      } else {
        showBanner('err', res.error || 'Could not approve stage.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleSubmitFix = async (stage: BackendOwnerStage) => {
    if (!fixNote.trim()) {
      showBanner('err', 'Please describe what the builder needs to fix.');
      return;
    }
    if (isDemoMode) {
      showBanner('ok', `Demo preview: Fix requested on Stage ${stage.stageNumber}.`);
      setFixStageId(null);
      setFixNote('');
      return;
    }
    setBusyKey(`fix-${stage.id}`);
    try {
      const res = await requestProjectStageFix(projectId, stage.id, fixNote.trim());
      if (res.ok) {
        setFixStageId(null);
        setFixNote('');
        showBanner('ok', `Fix request sent to ${project.contractor.name} (48h response window).`);
      } else {
        showBanner('err', res.error || 'Could not submit fix request.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddStageComment = async (stage: BackendOwnerStage) => {
    if (!commentDraft.trim()) return;
    if (isDemoMode) {
      setCommentDraft('');
      setCommentStageId(null);
      showBanner('ok', 'Demo preview: Comment posted.');
      return;
    }
    setBusyKey(`comment-${stage.id}`);
    try {
      const ok = await addProjectStageComment(projectId, stage.id, commentDraft.trim());
      if (ok) {
        setCommentDraft('');
        setCommentStageId(null);
        showBanner('ok', 'Comment synced to builder stage log.');
      } else {
        showBanner('err', 'Failed to post stage comment.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleSendChat = async () => {
    const text = chatDraft.trim();
    if (!text) return;
    if (isDemoMode) {
      setChatDraft('');
      showBanner('ok', 'Demo preview: Switch off Demo Mode to chat live with your builder.');
      return;
    }
    setBusyKey('chat-send');
    try {
      const ok = await sendChatMessage({ projectId, text });
      if (ok) {
        setChatDraft('');
      } else {
        showBanner('err', 'Could not send message. Check server connection.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeposit = async () => {
    const amount = Math.max(10000, parseInt(depositInput.replace(/[^0-9]/g, ''), 10) || 0);
    if (amount < 10000) {
      showBanner('err', 'Minimum escrow deposit is ₦10,000.');
      return;
    }
    if (isDemoMode) {
      showBanner('ok', `Demo preview: Deposited ${formatNaira(amount)}.`);
      return;
    }
    setBusyKey('deposit');
    try {
      const res = await depositProjectEscrow({
        projectId,
        amountNaira: amount,
        method: 'bank_transfer',
      });
      if (res.ok) {
        showBanner(
          'ok',
          `${formatNaira(amount)} deposited into escrow (${res.reference}). Builder notified!`
        );
      } else {
        showBanner('err', res.error || 'Deposit failed.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleAcceptPlan = async () => {
    if (isDemoMode) {
      showBanner('ok', 'Demo preview: Switch off Demo Mode to lock a live plan.');
      return;
    }
    setBusyKey('accept-plan');
    try {
      const res = await acceptProposedPlan(project.id);
      if (res.ok) {
        showBanner('ok', 'Plan accepted & contract locked! Project is now live.');
        setTimeout(onClose, 900);
      } else {
        showBanner('err', res.error || 'Could not accept plan.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleSendPlanNote = async (markRevision: boolean) => {
    if (!planNoteDraft.trim() || !planBrief) return;
    setBusyKey(markRevision ? 'plan-rev' : 'plan-msg');
    try {
      const ok = await sendPlanNegotiationMessage({
        requestId: planBrief.id,
        planId: planBrief.planId || project.id,
        text: planNoteDraft.trim(),
        markRevisionsRequested: markRevision,
        companyId: planBrief.companyId,
        companyName: planBrief.companyName,
        projectTitle: planBrief.title,
      });
      if (ok) {
        setPlanNoteDraft('');
        showBanner(
          'ok',
          markRevision
            ? 'Revision request sent to builder.'
            : 'Message delivered to builder.'
        );
      } else {
        showBanner('err', 'Failed to send plan note.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const statusTone = (status: string) => {
    if (status === 'Approved' || status === 'Paid to Builder' || status === 'Approved & Signed') {
      return { bg: palette.greenBg, border: palette.greenBorder, text: palette.greenText };
    }
    if (status === 'Ready for Review' || status === 'Fix Requested' || status === 'Active Dispute') {
      return { bg: palette.brandSoftBg, border: palette.brandSoftBorder, text: palette.brandSoftText };
    }
    return { bg: palette.surfaceSubtle, border: palette.border, text: palette.textSecondary };
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.overlay, { backgroundColor: palette.drawerBackdrop }]}>
        <View
          style={[
            styles.sheet,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}>
          {/* Top Header */}
          <View style={[styles.header, { borderBottomColor: palette.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.kicker, fontStyle('bold'), { color: palette.brandOrange }]}>
                {mode === 'plan' ? 'PROPOSED PLAN & CONTRACT' : `${project.jobId} · LIVE WORKSPACE`}
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.title, fontStyle('extrabold'), { color: palette.textPrimary }]}>
                {project.title}
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.sub, fontStyle('medium'), { color: palette.textMuted }]}>
                {project.contractor.name} · {project.location}
              </Text>
            </View>

            <Pressable
              onPress={() => refreshAllData()}
              style={[styles.iconPill, { backgroundColor: palette.surfaceSubtle, borderColor: palette.border }]}>
              <Text style={[styles.iconPillTxt, fontStyle('bold'), { color: palette.textSecondary }]}>
                ↻
              </Text>
            </Pressable>

            <Pressable
              onPress={onClose}
              style={[styles.iconPill, { backgroundColor: palette.surfaceSubtle, borderColor: palette.border }]}>
              <Text style={[styles.iconPillTxt, fontStyle('bold'), { color: palette.textSecondary }]}>
                ✕
              </Text>
            </Pressable>
          </View>

          {banner && (
            <View
              style={[
                styles.banner,
                {
                  backgroundColor: banner.tone === 'ok' ? palette.greenBg : '#FFF1F2',
                  borderColor: banner.tone === 'ok' ? palette.greenBorder : '#FECDD3',
                },
              ]}>
              <Text
                style={[
                  styles.bannerTxt,
                  fontStyle('bold'),
                  { color: banner.tone === 'ok' ? palette.greenText : '#BE123C' },
                ]}>
                {banner.tone === 'ok' ? '✓ ' : '⚠ '}
                {banner.text}
              </Text>
            </View>
          )}

          {mode === 'plan' ? (
            /* ────────── PLAN & CONTRACT REVIEW VIEW ────────── */
            <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
              <View
                style={[
                  styles.summaryBox,
                  { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
                ]}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.metaLbl, fontStyle('bold'), { color: palette.textMuted }]}>
                    PROPOSED BUDGET
                  </Text>
                  <Text style={[styles.metaVal, fontStyle('extrabold'), { color: palette.brandOrange }]}>
                    {project.escrowAmount}
                  </Text>
                </View>
                <View style={styles.rowBetween}>
                  <Text style={[styles.metaLbl, fontStyle('bold'), { color: palette.textMuted }]}>
                    STAGES &amp; DURATION
                  </Text>
                  <Text style={[styles.metaVal, fontStyle('bold'), { color: palette.textPrimary }]}>
                    {planBrief?.proposedPlan?.stages?.length || project.milestonesTotal} stages ·{' '}
                    {planBrief?.proposedPlan?.typicalDuration || 'Per schedule'}
                  </Text>
                </View>
                {!!planBrief?.contractorNotes && (
                  <Text style={[styles.notesTxt, fontStyle('regular'), { color: palette.textSecondary }]}>
                    “{planBrief.contractorNotes}”
                  </Text>
                )}
              </View>

              <Text style={[styles.sectionTitle, fontStyle('extrabold'), { color: palette.textPrimary }]}>
                Agreed Stage Sequence
              </Text>
              {(planBrief?.proposedPlan?.stages || []).length === 0 ? (
                <Text style={[styles.emptyTxt, fontStyle('regular'), { color: palette.textMuted }]}>
                  Standard milestone stages will be initialized when you accept this plan.
                </Text>
              ) : (
                (planBrief?.proposedPlan?.stages || []).map((stg, idx) => (
                  <View
                    key={`${stg.order}-${idx}`}
                    style={[
                      styles.card,
                      { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
                    ]}>
                    <Text style={[styles.cardTitle, fontStyle('bold'), { color: palette.textPrimary }]}>
                      Stage {stg.order || idx + 1}: {stg.title}
                    </Text>
                    <Text style={[styles.cardDesc, fontStyle('regular'), { color: palette.textSecondary }]}>
                      Required Proof: {stg.evidence}
                    </Text>
                  </View>
                ))
              )}

              {/* Negotiation Messages */}
              <Text style={[styles.sectionTitle, fontStyle('extrabold'), { color: palette.textPrimary }]}>
                Plan Negotiation Thread
              </Text>
              {(planBrief?.negotiationMessages || []).length === 0 ? (
                <Text style={[styles.emptyTxt, fontStyle('regular'), { color: palette.textMuted }]}>
                  No negotiation notes yet. Ask a question or request revisions below.
                </Text>
              ) : (
                (planBrief?.negotiationMessages || []).map((msg) => (
                  <View
                    key={msg.id}
                    style={[
                      styles.msgBubble,
                      msg.sender === 'owner'
                        ? { backgroundColor: palette.brandSoftBg, borderColor: palette.brandSoftBorder, alignSelf: 'flex-end' }
                        : { backgroundColor: palette.surfaceSubtle, borderColor: palette.border, alignSelf: 'flex-start' },
                    ]}>
                    <Text style={[styles.msgAuthor, fontStyle('bold'), { color: palette.textPrimary }]}>
                      {msg.senderName} · {msg.timestamp}
                    </Text>
                    <Text style={[styles.msgBody, fontStyle('regular'), { color: palette.textSecondary }]}>
                      {msg.text}
                    </Text>
                  </View>
                ))
              )}

              <TextInput
                value={planNoteDraft}
                onChangeText={setPlanNoteDraft}
                placeholder="Write a note or request plan changes from the builder..."
                placeholderTextColor={palette.textMuted}
                multiline
                style={[
                  styles.textArea,
                  fontStyle('regular'),
                  { backgroundColor: palette.surfaceSubtle, borderColor: palette.border, color: palette.textPrimary },
                ]}
              />

              <View style={styles.btnRow}>
                <Pressable
                  disabled={!!busyKey || !planNoteDraft.trim()}
                  onPress={() => handleSendPlanNote(true)}
                  style={[
                    styles.secondaryBtn,
                    { borderColor: palette.border, opacity: !planNoteDraft.trim() ? 0.5 : 1 },
                  ]}>
                  <Text style={[styles.secondaryBtnTxt, fontStyle('bold'), { color: palette.textPrimary }]}>
                    Request Revisions
                  </Text>
                </Pressable>
                <Pressable
                  disabled={!!busyKey}
                  onPress={handleAcceptPlan}
                  style={[styles.primaryBtn, { backgroundColor: palette.brandOrange }]}>
                  {busyKey === 'accept-plan' ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={[styles.primaryBtnTxt, fontStyle('extrabold')]}>
                      ✓ Accept Plan &amp; Start
                    </Text>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          ) : (
            /* ────────── ACTIVE PROJECT WORKSPACE ────────── */
            <>
              {/* Workspace Tabs */}
              <View style={[styles.tabRow, { borderBottomColor: palette.border }]}>
                {(
                  [
                    { id: 'stages', label: `Stages (${stages.length})` },
                    { id: 'chat', label: 'Chat' },
                    { id: 'escrow', label: 'Escrow' },
                    { id: 'issues', label: `Issues (${disputes.length + changeRequests.length})` },
                  ] as const
                ).map((item) => {
                  const active = tab === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => setTab(item.id)}
                      style={[
                        styles.tabBtn,
                        active && { borderBottomColor: palette.brandOrange, borderBottomWidth: 2.5 },
                      ]}>
                      <Text
                        style={[
                          styles.tabTxt,
                          fontStyle(active ? 'extrabold' : 'semibold'),
                          { color: active ? palette.brandOrange : palette.textMuted },
                        ]}>
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {tab === 'stages' && (
                <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
                  {/* Progress Bar */}
                  <View
                    style={[
                      styles.summaryBox,
                      { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
                    ]}>
                    <View style={styles.rowBetween}>
                      <Text style={[styles.metaLbl, fontStyle('bold'), { color: palette.textMuted }]}>
                        VERIFIED PROGRESS
                      </Text>
                      <Text style={[styles.metaVal, fontStyle('extrabold'), { color: palette.greenText }]}>
                        {project.progressPercent}% ({project.milestonesCount}/{project.milestonesTotal})
                      </Text>
                    </View>
                    <View style={[styles.progressTrack, { backgroundColor: palette.border }]}>
                      <View
                        style={[
                          styles.progressFill,
                          { width: `${project.progressPercent}%`, backgroundColor: palette.brandOrange },
                        ]}
                      />
                    </View>
                  </View>

                  {stages.length === 0 ? (
                    <Text style={[styles.emptyTxt, fontStyle('regular'), { color: palette.textMuted }]}>
                      No stages synced yet for this project. Pull to refresh or check back once the builder updates Stage 1.
                    </Text>
                  ) : (
                    stages.map((stg) => {
                      const tone = statusTone(stg.status);
                      const isReady = stg.status === 'Ready for Review';
                      const isApproved = stg.status === 'Approved';
                      return (
                        <View
                          key={stg.id}
                          style={[
                            styles.card,
                            {
                              backgroundColor: palette.surfaceSubtle,
                              borderColor: isReady ? palette.brandOrange : palette.border,
                            },
                          ]}>
                          <View style={styles.rowBetween}>
                            <Text
                              style={[
                                styles.cardTitle,
                                fontStyle('extrabold'),
                                { color: palette.textPrimary, flex: 1 },
                              ]}>
                              Stage {stg.stageNumber}: {stg.title}
                            </Text>
                            <View
                              style={[
                                styles.badge,
                                { backgroundColor: tone.bg, borderColor: tone.border },
                              ]}>
                              <Text style={[styles.badgeTxt, fontStyle('bold'), { color: tone.text }]}>
                                {stg.status}
                              </Text>
                            </View>
                          </View>

                          <Text style={[styles.cardDesc, fontStyle('regular'), { color: palette.textSecondary }]}>
                            {stg.description}
                          </Text>

                          <View style={styles.rowBetween}>
                            <Text style={[styles.metaSmall, fontStyle('semibold'), { color: palette.textMuted }]}>
                              Tranche: {formatNaira(stg.trancheAmount)} ({stg.weightPercent}%)
                            </Text>
                            <Text style={[styles.metaSmall, fontStyle('semibold'), { color: palette.textMuted }]}>
                              Proofs: {stg.proofMedia?.length || 0}
                            </Text>
                          </View>

                          {/* Proof thumbnails if uploaded by Company */}
                          {Array.isArray(stg.proofMedia) && stg.proofMedia.length > 0 && (
                            <ScrollView
                              horizontal
                              showsHorizontalScrollIndicator={false}
                              contentContainerStyle={{ gap: 8, marginTop: 4 }}>
                              {stg.proofMedia.map((pm) => (
                                <View
                                  key={pm.id}
                                  style={[styles.proofThumbCard, { borderColor: palette.border, backgroundColor: palette.surface }]}>
                                  <Image source={{ uri: pm.url }} style={styles.proofThumbImg} />
                                  <Text
                                    numberOfLines={1}
                                    style={[styles.proofThumbLabel, fontStyle('semibold'), { color: palette.textPrimary }]}>
                                    {pm.title}
                                  </Text>
                                </View>
                              ))}
                            </ScrollView>
                          )}

                          {/* Stage Comments */}
                          {Array.isArray(stg.comments) && stg.comments.length > 0 && (
                            <View style={{ gap: 4, marginTop: 4 }}>
                              {stg.comments.slice(-2).map((cm) => (
                                <Text
                                  key={cm.id}
                                  style={[styles.metaSmall, fontStyle('regular'), { color: palette.textSecondary }]}>
                                  <Text style={fontStyle('bold')}>{cm.authorName}: </Text>
                                  {cm.text}
                                </Text>
                              ))}
                            </View>
                          )}

                          {/* Action Buttons */}
                          {!isApproved && (
                            <View style={styles.btnRow}>
                              {isReady && (
                                <>
                                  <Pressable
                                    disabled={!!busyKey}
                                    onPress={() => handleApproveStage(stg)}
                                    style={[styles.miniPrimary, { backgroundColor: palette.greenAccent }]}>
                                    {busyKey === `approve-${stg.id}` ? (
                                      <ActivityIndicator color="#FFFFFF" size="small" />
                                    ) : (
                                      <Text style={[styles.miniPrimaryTxt, fontStyle('bold')]}>
                                        ✓ Approve &amp; Release Pay
                                      </Text>
                                    )}
                                  </Pressable>
                                  <Pressable
                                    onPress={() =>
                                      setFixStageId((prev) => (prev === stg.id ? null : stg.id))
                                    }
                                    style={[styles.miniOutline, { borderColor: '#FECDD3', backgroundColor: '#FFF1F2' }]}>
                                    <Text style={[styles.miniOutlineTxt, fontStyle('bold'), { color: '#BE123C' }]}>
                                      Request Fix
                                    </Text>
                                  </Pressable>
                                </>
                              )}
                              <Pressable
                                onPress={() =>
                                  setCommentStageId((prev) => (prev === stg.id ? null : stg.id))
                                }
                                style={[styles.miniOutline, { borderColor: palette.border, backgroundColor: palette.surface }]}>
                                <Text style={[styles.miniOutlineTxt, fontStyle('bold'), { color: palette.textPrimary }]}>
                                  Comment
                                </Text>
                              </Pressable>
                            </View>
                          )}

                          {/* Inline Fix Request Input */}
                          {fixStageId === stg.id && (
                            <View style={{ gap: 6, marginTop: 4 }}>
                              <TextInput
                                value={fixNote}
                                onChangeText={setFixNote}
                                placeholder="Describe the issue the builder must fix..."
                                placeholderTextColor={palette.textMuted}
                                style={[
                                  styles.input,
                                  fontStyle('regular'),
                                  { backgroundColor: palette.surface, borderColor: '#FECDD3', color: palette.textPrimary },
                                ]}
                              />
                              <Pressable
                                disabled={!!busyKey}
                                onPress={() => handleSubmitFix(stg)}
                                style={[styles.miniPrimary, { backgroundColor: '#E11D48' }]}>
                                <Text style={[styles.miniPrimaryTxt, fontStyle('bold')]}>
                                  Send Fix Request to Builder
                                </Text>
                              </Pressable>
                            </View>
                          )}

                          {/* Inline Comment Input */}
                          {commentStageId === stg.id && (
                            <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                              <TextInput
                                value={commentDraft}
                                onChangeText={setCommentDraft}
                                placeholder="Add a comment on this stage..."
                                placeholderTextColor={palette.textMuted}
                                style={[
                                  styles.input,
                                  fontStyle('regular'),
                                  { flex: 1, backgroundColor: palette.surface, borderColor: palette.border, color: palette.textPrimary },
                                ]}
                              />
                              <Pressable
                                disabled={!!busyKey || !commentDraft.trim()}
                                onPress={() => handleAddStageComment(stg)}
                                style={[styles.miniPrimary, { backgroundColor: palette.brandOrange }]}>
                                <Text style={[styles.miniPrimaryTxt, fontStyle('bold')]}>Post</Text>
                              </Pressable>
                            </View>
                          )}
                        </View>
                      );
                    })
                  )}
                </ScrollView>
              )}

              {tab === 'chat' && (
                <View style={{ flex: 1 }}>
                  <ScrollView
                    ref={chatScrollRef}
                    onContentSizeChange={() => chatScrollRef.current?.scrollToEnd({ animated: true })}
                    style={[styles.body, { backgroundColor: palette.canvasBg }]}
                    contentContainerStyle={styles.bodyContent}>
                    {!conversation || conversation.messages.length === 0 ? (
                      <Text style={[styles.emptyTxt, fontStyle('regular'), { color: palette.textMuted }]}>
                        Start messaging {project.contractor.name}. Messages sync directly to the Company Project Dashboard.
                      </Text>
                    ) : (
                      conversation.messages.map((msg) => {
                        const isOwner = msg.sender === 'owner';
                        return (
                          <View
                            key={msg.id}
                            style={[
                              styles.msgBubble,
                              isOwner
                                ? {
                                    backgroundColor: palette.brandPrimaryBtn,
                                    borderColor: palette.brandPrimaryBtn,
                                    alignSelf: 'flex-end',
                                  }
                                : {
                                    backgroundColor: palette.surface,
                                    borderColor: palette.border,
                                    alignSelf: 'flex-start',
                                  },
                            ]}>
                            {!isOwner && (
                              <Text style={[styles.msgAuthor, fontStyle('bold'), { color: palette.brandSoftText }]}>
                                {msg.senderName}
                              </Text>
                            )}
                            <Text
                              style={[
                                styles.msgBody,
                                fontStyle('regular'),
                                { color: isOwner ? '#FFFFFF' : palette.textPrimary },
                              ]}>
                              {msg.text}
                            </Text>
                            <Text
                              style={[
                                styles.msgTime,
                                fontStyle('medium'),
                                { color: isOwner ? 'rgba(255,255,255,0.75)' : palette.textMuted },
                              ]}>
                              {msg.timestamp}
                            </Text>
                          </View>
                        );
                      })
                    )}
                  </ScrollView>

                  <View style={[styles.chatComposer, { borderTopColor: palette.border, backgroundColor: palette.surface }]}>
                    <TextInput
                      value={chatDraft}
                      onChangeText={setChatDraft}
                      placeholder={`Message ${project.contractor.name}...`}
                      placeholderTextColor={palette.textMuted}
                      onSubmitEditing={handleSendChat}
                      style={[
                        styles.input,
                        fontStyle('regular'),
                        { flex: 1, backgroundColor: palette.surfaceSubtle, borderColor: palette.border, color: palette.textPrimary },
                      ]}
                    />
                    <Pressable
                      disabled={!!busyKey || !chatDraft.trim()}
                      onPress={handleSendChat}
                      style={[
                        styles.miniPrimary,
                        {
                          backgroundColor: chatDraft.trim() ? palette.brandOrange : palette.border,
                          height: 40,
                          paddingHorizontal: 16,
                        },
                      ]}>
                      <Text style={[styles.miniPrimaryTxt, fontStyle('bold')]}>Send</Text>
                    </Pressable>
                  </View>
                </View>
              )}

              {tab === 'escrow' && (
                <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
                  <View
                    style={[
                      styles.summaryBox,
                      { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
                    ]}>
                    <Text style={[styles.sectionTitle, fontStyle('extrabold'), { color: palette.textPrimary }]}>
                      Fund Project Escrow
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <TextInput
                        value={depositInput}
                        onChangeText={setDepositInput}
                        keyboardType="numeric"
                        placeholder="Amount in Naira"
                        placeholderTextColor={palette.textMuted}
                        style={[
                          styles.input,
                          fontStyle('bold'),
                          { flex: 1, backgroundColor: palette.surface, borderColor: palette.border, color: palette.textPrimary },
                        ]}
                      />
                      <Pressable
                        disabled={!!busyKey}
                        onPress={handleDeposit}
                        style={[styles.miniPrimary, { backgroundColor: palette.brandOrange, height: 40, paddingHorizontal: 14 }]}>
                        {busyKey === 'deposit' ? (
                          <ActivityIndicator color="#FFFFFF" size="small" />
                        ) : (
                          <Text style={[styles.miniPrimaryTxt, fontStyle('bold')]}>+ Deposit</Text>
                        )}
                      </Pressable>
                    </View>
                  </View>

                  <Text style={[styles.sectionTitle, fontStyle('extrabold'), { color: palette.textPrimary }]}>
                    Milestone Tranches
                  </Text>
                  {tranches.length === 0 ? (
                    <Text style={[styles.emptyTxt, fontStyle('regular'), { color: palette.textMuted }]}>
                      No tranches configured yet.
                    </Text>
                  ) : (
                    tranches.map((t) => {
                      const tone = statusTone(t.status);
                      return (
                        <View
                          key={t.id}
                          style={[
                            styles.card,
                            { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
                          ]}>
                          <View style={styles.rowBetween}>
                            <Text style={[styles.cardTitle, fontStyle('bold'), { color: palette.textPrimary, flex: 1 }]}>
                              {t.title}
                            </Text>
                            <Text style={[styles.metaVal, fontStyle('extrabold'), { color: palette.textPrimary }]}>
                              {formatNaira(t.amount)}
                            </Text>
                          </View>
                          <View style={styles.rowBetween}>
                            <View style={[styles.badge, { backgroundColor: tone.bg, borderColor: tone.border }]}>
                              <Text style={[styles.badgeTxt, fontStyle('bold'), { color: tone.text }]}>
                                {t.contractorConfirmed ? 'Builder Confirmed Receipt' : t.status}
                              </Text>
                            </View>
                            {!!t.bankSessionId && (
                              <Text style={[styles.metaSmall, fontStyle('medium'), { color: palette.textMuted }]}>
                                {t.bankSessionId}
                              </Text>
                            )}
                          </View>
                        </View>
                      );
                    })
                  )}
                </ScrollView>
              )}

              {tab === 'issues' && (
                <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
                  <Text style={[styles.sectionTitle, fontStyle('extrabold'), { color: palette.textPrimary }]}>
                    Extra Work / Variation Orders ({changeRequests.length})
                  </Text>
                  {changeRequests.length === 0 ? (
                    <Text style={[styles.emptyTxt, fontStyle('regular'), { color: palette.textMuted }]}>
                      No extra work requests on this project.
                    </Text>
                  ) : (
                    changeRequests.map((cr) => {
                      const waiting =
                        cr.status === 'Waiting for Your Approval' ||
                        cr.status === 'Awaiting Owner Approval';
                      return (
                        <View
                          key={cr.id}
                          style={[
                            styles.card,
                            { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
                          ]}>
                          <View style={styles.rowBetween}>
                            <Text style={[styles.cardTitle, fontStyle('bold'), { color: palette.textPrimary, flex: 1 }]}>
                              {cr.title}
                            </Text>
                            <Text style={[styles.metaVal, fontStyle('extrabold'), { color: palette.brandOrange }]}>
                              {cr.costImpact >= 0 ? '+' : ''}
                              {formatNaira(cr.costImpact)}
                            </Text>
                          </View>
                          <Text style={[styles.cardDesc, fontStyle('regular'), { color: palette.textSecondary }]}>
                            {cr.reason || cr.boqSummary || 'Extra scope requested'} · {cr.status}
                          </Text>
                          {waiting && !isDemoMode && (
                            <View style={styles.btnRow}>
                              <Pressable
                                onPress={async () => {
                                  const ok = await respondToChangeRequest(projectId, cr.id, 'Approved');
                                  if (ok) showBanner('ok', `Approved "${cr.title}". Builder notified.`);
                                }}
                                style={[styles.miniPrimary, { backgroundColor: palette.greenAccent }]}>
                                <Text style={[styles.miniPrimaryTxt, fontStyle('bold')]}>Approve</Text>
                              </Pressable>
                              <Pressable
                                onPress={async () => {
                                  const ok = await respondToChangeRequest(projectId, cr.id, 'Declined');
                                  if (ok) showBanner('ok', `Declined "${cr.title}". Builder notified.`);
                                }}
                                style={[styles.miniOutline, { borderColor: '#FECDD3', backgroundColor: '#FFF1F2' }]}>
                                <Text style={[styles.miniOutlineTxt, fontStyle('bold'), { color: '#BE123C' }]}>
                                  Decline
                                </Text>
                              </Pressable>
                            </View>
                          )}
                        </View>
                      );
                    })
                  )}

                  <Text style={[styles.sectionTitle, fontStyle('extrabold'), { color: palette.textPrimary, marginTop: 8 }]}>
                    Fixes &amp; Disputes ({disputes.length})
                  </Text>
                  {disputes.length === 0 ? (
                    <Text style={[styles.emptyTxt, fontStyle('regular'), { color: palette.textMuted }]}>
                      Zero open defects or disputes on this site.
                    </Text>
                  ) : (
                    disputes.map((d) => (
                      <View
                        key={d.id}
                        style={[
                          styles.card,
                          { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
                        ]}>
                        <View style={styles.rowBetween}>
                          <Text style={[styles.cardTitle, fontStyle('bold'), { color: palette.textPrimary, flex: 1 }]}>
                            {d.title}
                          </Text>
                          <Text style={[styles.metaSmall, fontStyle('bold'), { color: palette.brandOrange }]}>
                            {d.disputeCode || d.status}
                          </Text>
                        </View>
                        <Text style={[styles.cardDesc, fontStyle('regular'), { color: palette.textSecondary }]}>
                          {d.whatHappened}
                        </Text>
                        <Text style={[styles.metaSmall, fontStyle('semibold'), { color: palette.textMuted }]}>
                          Status: {d.cureStatus || d.status}
                        </Text>
                      </View>
                    ))
                  )}
                </ScrollView>
              )}
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    height: '88%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  kicker: { fontSize: 10, letterSpacing: 0.6 },
  title: { fontSize: 17, marginTop: 1 },
  sub: { fontSize: 12, marginTop: 1 },
  iconPill: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPillTxt: { fontSize: 14 },
  banner: {
    marginHorizontal: 14,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  bannerTxt: { fontSize: 12, lineHeight: 16 },
  tabRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    paddingHorizontal: 10,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  tabTxt: { fontSize: 12 },
  body: { flex: 1 },
  bodyContent: { padding: 14, gap: 10, paddingBottom: 28 },
  summaryBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  metaLbl: { fontSize: 10.5, letterSpacing: 0.4 },
  metaVal: { fontSize: 13 },
  metaSmall: { fontSize: 11.5 },
  notesTxt: { fontSize: 12, lineHeight: 17, fontStyle: 'italic' },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  sectionTitle: { fontSize: 14, marginTop: 2 },
  emptyTxt: { fontSize: 12.5, lineHeight: 18 },
  card: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  cardTitle: { fontSize: 13.5 },
  cardDesc: { fontSize: 12, lineHeight: 17 },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeTxt: { fontSize: 10 },
  proofThumbCard: {
    width: 110,
    borderRadius: 8,
    borderWidth: 1,
    overflow: 'hidden',
  },
  proofThumbImg: { width: '100%', height: 68 },
  proofThumbLabel: { fontSize: 10, padding: 5 },
  btnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  miniPrimary: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPrimaryTxt: { color: '#FFFFFF', fontSize: 12 },
  miniOutline: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniOutlineTxt: { fontSize: 12 },
  primaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  primaryBtnTxt: { color: '#FFFFFF', fontSize: 13 },
  secondaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  secondaryBtnTxt: { fontSize: 12.5 },
  input: {
    height: 40,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    fontSize: 13,
  },
  textArea: {
    minHeight: 74,
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  msgBubble: {
    maxWidth: '84%',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 3,
  },
  msgAuthor: { fontSize: 10.5 },
  msgBody: { fontSize: 12.5, lineHeight: 17 },
  msgTime: { fontSize: 10, alignSelf: 'flex-end' },
  chatComposer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderTopWidth: 1,
  },
});

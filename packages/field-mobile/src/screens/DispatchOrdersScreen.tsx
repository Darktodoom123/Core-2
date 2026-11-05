import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { JobActionBar } from '../components/cards/job-card/job-action-bar';
import { hasPrimaryAction } from '../components/cards/job-card/job-primary-action';
import { JobReplyBar } from '../components/cards/job-card/job-reply-bar';
import { JobListItemCard } from '../components/cards/JobListItemCard';
import { Icon } from '../components/common/Icon';
import { SkeletonList } from '../components/common/skeleton-list';
import { TileScreenHeader } from '../components/layout/tile-screen-header';
import { ReportDelayModal } from '../components/sheets/ReportDelayModal';
import { DigitalSignatureModal } from '../components/signature/DigitalSignatureModal';
import type { DigitalSignatureData } from '../components/signature/DigitalSignatureModal';
import type { FieldApiClient } from '../services/apiClient';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import type {
    DispatchJob,
    DispatchStatus,
    OutboxCommand,
    ReportDelayPayload,
} from '../types/index';
import { defaultIntakeTab, splitIntakeJobs } from './dispatch/intake-tabs';
import type { DispatchTab } from './dispatch/intake-tabs';
import { JobHistoryDetailSheet } from './dispatch/job-history-detail-sheet';
import { JobHistoryList } from './dispatch/job-history-list';
import { useJobHistory } from './dispatch/use-job-history';
import { useJobHistoryDetail } from './dispatch/use-job-history-detail';

export interface DispatchOrdersScreenProps {
    jobs: DispatchJob[];
    /** The job list is still loading from the server. */
    isLoading?: boolean;
    /** The operator's unit; the header strip reads "CRN-2504 · 1 order". */
    unitCode?: string;
    /** Loads the History tab; finished jobs come only from the server. */
    apiClient?: FieldApiClient;
    onBack?: () => void;
    onAcceptAssignment?: (
        jobId: number,
        assignmentId: number,
        version: number,
    ) => void;
    onRejectAssignment?: (
        jobId: number,
        assignmentId: number,
        reason: string,
        version: number,
    ) => void;
    onSelectJob?: (jobId: number) => void;
    onTransitionStatus?: (
        jobId: number,
        nextStatus: DispatchStatus,
        version: number,
        signatureData?: DigitalSignatureData,
    ) => void;
    onOpenDvir?: () => void;
    /** Delegates delay reporting to a parent that owns its own delay form. */
    onReportDelay?: (job: DispatchJob) => void;
    /** Submits a delay from this screen's own delay form. */
    onSubmitDelay?: (
        jobId: number,
        payload: ReportDelayPayload,
    ) => Promise<void> | void;
    conflictedCommands?: OutboxCommand[];
    outboxCommands?: OutboxCommand[];
    onAcceptServerState?: (commandId: string) => void;
    onRetryNewVersion?: (commandId: string, newVersion: number) => void;
    testID?: string;
    backTestID?: string;
}

const SECTION_LABELS: Record<DispatchTab, string> = {
    pending: 'Needs your reply',
    scheduled: 'Soonest first',
    active: 'Under way',
    history: 'History',
};

export const DispatchOrdersScreen: React.FC<DispatchOrdersScreenProps> = ({
    jobs: allJobs,
    isLoading = false,
    unitCode,
    apiClient,
    onBack,
    onAcceptAssignment,
    onRejectAssignment,
    onSelectJob,
    onTransitionStatus,
    onOpenDvir,
    onReportDelay,
    onSubmitDelay,
    conflictedCommands,
    outboxCommands,
    onAcceptServerState,
    onRetryNewVersion,
    testID = 'dispatch-orders-screen',
    backTestID = 'dispatch-back-btn',
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    // Each live job sits in one tab; History loads finished jobs separately.
    const intake = splitIntakeJobs(allJobs);
    const {
        pending: pendingJobs,
        scheduled: scheduledJobs,
        active: activeJobs,
    } = intake;
    const liveJobCount =
        pendingJobs.length + scheduledJobs.length + activeJobs.length;
    const [userTab, setUserTab] = useState<DispatchTab | null>(null);
    const [delayModalJob, setDelayModalJob] = useState<DispatchJob | null>(
        null,
    );

    const selectedTab: DispatchTab = userTab ?? defaultIntakeTab(intake);
    const displayedJobs =
        selectedTab === 'pending'
            ? pendingJobs
            : selectedTab === 'scheduled'
              ? scheduledJobs
              : activeJobs;
    // The bar features one job's next step; every other job keeps its own.
    const featuredJob =
        selectedTab === 'scheduled' || selectedTab === 'active'
            ? displayedJobs.find((job) => hasPrimaryAction(job))
            : undefined;
    const featuredReply =
        selectedTab === 'pending' && onAcceptAssignment && onRejectAssignment
            ? displayedJobs[0]
            : undefined;
    const [completionJob, setCompletionJob] = useState<DispatchJob | null>(
        null,
    );
    const history = useJobHistory(apiClient);
    const historyDetail = useJobHistoryDetail(apiClient);
    // The count sits on its own line so four tabs never wrap mid-label.
    const tabs: Array<{
        id: DispatchTab;
        label: string;
        count?: number;
        a11y: string;
    }> = [
        {
            id: 'pending',
            label: 'Respond',
            count: pendingJobs.length,
            a11y: `Needs response tab, ${pendingJobs.length} orders`,
        },
        {
            id: 'scheduled',
            label: 'Scheduled',
            count: scheduledJobs.length,
            a11y: `Scheduled orders tab, ${scheduledJobs.length} not started yet`,
        },
        {
            id: 'active',
            label: 'Active',
            count: activeJobs.length,
            a11y: `Active orders tab, ${activeJobs.length} under way`,
        },
        { id: 'history', label: 'History', a11y: 'Finished jobs history tab' },
    ];
    const handleReportDelay =
        onReportDelay ?? (onSubmitDelay ? setDelayModalJob : undefined);

    return (
        <View style={styles.screenRoot} testID={testID}>
            <TileScreenHeader
                backAccessibilityHint="Returns to dashboard launcher"
                backAccessibilityLabel="Back to dashboard"
                backTestID={backTestID}
                context={
                    unitCode
                        ? `${unitCode} · ${liveJobCount} order${liveJobCount === 1 ? '' : 's'}`
                        : undefined
                }
                onBack={onBack}
                subtitle={`${pendingJobs.length} needs response · ${scheduledJobs.length} scheduled · ${activeJobs.length} active`}
                title="Dispatch orders"
            />

            {/* Segmented Filter Tab Rail */}
            <View style={styles.tabRailContainer}>
                {tabs.map((tab) => {
                    const isSelected = selectedTab === tab.id;

                    return (
                        <Pressable
                            accessibilityLabel={tab.a11y}
                            accessibilityRole="tab"
                            accessibilityState={{ selected: isSelected }}
                            key={tab.id}
                            onPress={() => {
                                setUserTab(tab.id);

                                if (tab.id === 'history') {
                                    history.ensureLoaded();
                                }
                            }}
                            style={[
                                styles.tabItem,
                                isSelected && styles.tabItemActive,
                            ]}
                            testID={`intake-tab-${tab.id}`}
                        >
                            <Text
                                numberOfLines={1}
                                style={[
                                    styles.tabItemText,
                                    isSelected && styles.tabItemTextActive,
                                ]}
                            >
                                {tab.label}
                            </Text>
                            {tab.count !== undefined ? (
                                <View
                                    style={[
                                        styles.tabCountPill,
                                        tab.id === 'pending' &&
                                            tab.count > 0 &&
                                            styles.tabCountPillAttention,
                                    ]}
                                    testID={`intake-tab-count-${tab.id}`}
                                >
                                    <Text
                                        style={[
                                            styles.tabCountText,
                                            tab.id === 'pending' &&
                                                tab.count > 0 &&
                                                styles.tabCountTextAttention,
                                        ]}
                                    >
                                        {tab.count}
                                    </Text>
                                </View>
                            ) : null}
                        </Pressable>
                    );
                })}
            </View>

            {/* Scrollable Orders List */}
            <ScrollView
                accessibilityLabel="Dispatch orders list"
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
                style={styles.scrollView}
                testID="dispatch-orders-list"
            >
                {selectedTab === 'history' ? (
                    <JobHistoryList
                        history={history}
                        onOpenJob={historyDetail.open}
                    />
                ) : isLoading && allJobs.length === 0 ? (
                    <SkeletonList
                        label="Loading dispatch orders"
                        testID="dispatch-loading"
                    />
                ) : displayedJobs.length === 0 ? (
                    <View
                        style={styles.emptyCard}
                        testID="dispatch-intake-empty"
                    >
                        <View style={styles.emptyIconCircle}>
                            <Icon
                                color={theme.textSecondary}
                                name="clipboard"
                                size={40}
                            />
                        </View>
                        <Text style={styles.emptyTitle}>
                            {selectedTab === 'pending'
                                ? 'No orders need a reply'
                                : selectedTab === 'scheduled'
                                  ? 'Nothing scheduled'
                                  : 'No work under way'}
                        </Text>
                        <Text style={styles.emptySubtext}>
                            {selectedTab === 'pending'
                                ? 'New orders from dispatch show up here as soon as they arrive.'
                                : selectedTab === 'scheduled'
                                  ? 'Accepted jobs that have not started yet will appear here, soonest first.'
                                  : 'Jobs you are en route to, on site at, or working appear here.'}
                        </Text>
                    </View>
                ) : (
                    <>
                        <Text
                            accessibilityRole="header"
                            style={styles.sectionLabel}
                            testID="dispatch-section-label"
                        >
                            {SECTION_LABELS[selectedTab]}
                        </Text>
                        {displayedJobs.map((job) => {
                            const isPending =
                                job.my_assignment?.response_status ===
                                'pending';

                            const jobConflictedCommands =
                                conflictedCommands?.filter(
                                    (command) =>
                                        command.jobId === job.id ||
                                        (command.payload as any)
                                            ?.dispatch_job_id === job.id ||
                                        (command.payload as any)?.jobId ===
                                            job.id ||
                                        (!command.jobId && liveJobCount === 1),
                                );

                            const queuedDelayCommand = outboxCommands?.find(
                                (command) =>
                                    command.type === 'report_delay' &&
                                    (command.state === 'queued' ||
                                        command.state === 'syncing') &&
                                    (command.jobId === job.id ||
                                        (command.payload as any)
                                            ?.dispatch_job_id === job.id),
                            );

                            return (
                                <View
                                    key={job.id}
                                    style={styles.jobCardWrapper}
                                    testID={`dispatch-intake-job-${job.id}`}
                                >
                                    {/* Full Job Detail Card */}
                                    <View
                                        testID={`dispatch-job-context-${job.id}`}
                                    >
                                        <JobListItemCard
                                            conflictedCommands={
                                                jobConflictedCommands
                                            }
                                            job={job}
                                            hideAssignmentActions={
                                                isPending &&
                                                featuredReply?.id === job.id
                                            }
                                            onAcceptAssignment={
                                                onAcceptAssignment
                                            }
                                            onAcceptServerState={
                                                onAcceptServerState
                                            }
                                            onRejectAssignment={
                                                onRejectAssignment
                                            }
                                            onReportDelay={handleReportDelay}
                                            queuedDelayCommand={
                                                queuedDelayCommand
                                            }
                                            onRetryNewVersion={
                                                onRetryNewVersion
                                            }
                                            onSelectJob={onSelectJob}
                                            onTransitionStatus={
                                                onTransitionStatus
                                            }
                                            hidePrimaryAction={
                                                featuredJob?.id === job.id &&
                                                Boolean(onTransitionStatus)
                                            }
                                        />
                                    </View>
                                </View>
                            );
                        })}
                    </>
                )}
            </ScrollView>

            {featuredReply && onAcceptAssignment && onRejectAssignment ? (
                <JobReplyBar
                    job={featuredReply}
                    onAcceptAssignment={onAcceptAssignment}
                    onRejectAssignment={onRejectAssignment}
                />
            ) : null}

            {featuredJob && onTransitionStatus ? (
                <JobActionBar
                    job={featuredJob}
                    onRequestCompletion={() => setCompletionJob(featuredJob)}
                    onTransitionStatus={onTransitionStatus}
                />
            ) : null}

            <JobHistoryDetailSheet state={historyDetail} />

            {completionJob ? (
                <DigitalSignatureModal
                    allowNoClient
                    clientName={completionJob.client}
                    jobReference={completionJob.reference}
                    onClose={() => setCompletionJob(null)}
                    onConfirmSignature={(sigData) => {
                        setCompletionJob(null);
                        onTransitionStatus?.(
                            completionJob.id,
                            'completed',
                            completionJob.version,
                            sigData,
                        );
                    }}
                    requireWorkSummary
                    testID="dispatch-completion-signature"
                    visible
                />
            ) : null}

            {delayModalJob && onSubmitDelay ? (
                <ReportDelayModal
                    job={delayModalJob}
                    onClose={() => setDelayModalJob(null)}
                    onNavigateDvir={onOpenDvir}
                    onSubmit={async (payload) => {
                        await onSubmitDelay(delayModalJob.id, payload);
                        setDelayModalJob(null);
                    }}
                    visible
                />
            ) : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        screenRoot: {
            backgroundColor: theme.canvas,
            flex: 1,
        },
        tabRailContainer: {
            backgroundColor: theme.surface,
            borderBottomColor: theme.border,
            borderBottomWidth: 1,
            flexDirection: 'row',
        },
        tabItem: {
            alignItems: 'center',
            borderBottomColor: 'transparent',
            borderBottomWidth: 3,
            flex: 1,
            flexDirection: 'row',
            gap: 6,
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 6,
            paddingVertical: 4,
        },
        // Selected tab: an ink underline (selection, not action).
        tabItemActive: {
            borderBottomColor: theme.textPrimary,
        },
        tabItemText: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '500',
            textAlign: 'center',
        },
        // Counts sit in a small pill; replies waiting turn it orange.
        tabCountPill: {
            alignItems: 'center',
            backgroundColor: theme.border,
            borderRadius: 999,
            justifyContent: 'center',
            minWidth: 20,
            paddingHorizontal: 6,
        },
        // Frame 19: replies waiting get an orange ring, not a fill.
        tabCountPillAttention: {
            backgroundColor: theme.surface,
            borderColor: theme.warningOrange,
            borderWidth: 1,
        },
        tabCountTextAttention: {
            color: theme.warningOrangeText,
        },
        tabCountText: {
            color: theme.textPrimary,
            fontSize: 12,
            fontWeight: '700',
            lineHeight: 20,
        },
        tabItemTextActive: {
            color: theme.textPrimary,
            fontWeight: '700',
        },
        sectionLabel: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
            marginBottom: 8,
        },
        scrollView: {
            flex: 1,
        },
        scrollContent: {
            padding: 16,
            paddingBottom: 40,
        },
        jobCardWrapper: {
            gap: 12,
            marginBottom: 16,
        },
        // Resting panel: border only, no shadow.
        // Frame 70: centred in the open space, no card around it.
        emptyCard: {
            alignItems: 'center',
            paddingHorizontal: 29,
            paddingVertical: 64,
        },
        emptyIconCircle: {
            alignItems: 'center',
            backgroundColor: theme.border,
            borderRadius: 40,
            height: 80,
            justifyContent: 'center',
            marginBottom: 16,
            width: 80,
        },
        emptyTitle: {
            color: theme.textPrimary,
            fontSize: 18,
            fontWeight: '700',
            marginBottom: 8,
            textAlign: 'center',
        },
        emptySubtext: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
            textAlign: 'center',
        },
    });

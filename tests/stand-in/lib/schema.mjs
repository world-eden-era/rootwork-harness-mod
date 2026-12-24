// Der Ausschnitt aus GitHubs Schema, den die Ersatzwelt beantwortet. Namen, Typen und Argumente sind die echten;
// ein Feld, das es bei GitHub gibt und hier fehlt, meldet „does not implement“ statt „doesn't exist“ (known-fields.json).
import fs from "node:fs";
import { parseSchema } from "./graphql.mjs";

export const SDL = `
enum IssueState { OPEN CLOSED }
enum PullRequestState { OPEN CLOSED MERGED }
enum IssueStateReason { REOPENED NOT_PLANNED COMPLETED DUPLICATE }
enum IssueClosedStateReason { COMPLETED NOT_PLANNED DUPLICATE }
enum PullRequestUpdateState { OPEN CLOSED }
enum MergeableState { MERGEABLE CONFLICTING UNKNOWN }
enum MergeStateStatus { DIRTY UNKNOWN BLOCKED BEHIND DRAFT UNSTABLE HAS_HOOKS CLEAN }
enum PullRequestMergeMethod { MERGE SQUASH REBASE }
enum PullRequestReviewState { PENDING COMMENTED APPROVED CHANGES_REQUESTED DISMISSED }
enum PullRequestReviewDecision { CHANGES_REQUESTED APPROVED REVIEW_REQUIRED }
enum PullRequestReviewEvent { COMMENT APPROVE REQUEST_CHANGES DISMISS }
enum DiffSide { LEFT RIGHT }
enum PullRequestReviewThreadSubjectType { LINE FILE }
enum PullRequestReviewCommentState { PENDING SUBMITTED }
enum PatchStatus { ADDED DELETED RENAMED COPIED MODIFIED CHANGED }
enum MilestoneState { OPEN CLOSED }
enum OrderDirection { ASC DESC }
enum IssueOrderField { CREATED_AT UPDATED_AT COMMENTS }
enum PullRequestOrderField { CREATED_AT UPDATED_AT }
enum IssueCommentOrderField { UPDATED_AT }
enum LabelOrderField { NAME CREATED_AT ISSUE_COUNT }
enum MilestoneOrderField { DUE_DATE CREATED_AT UPDATED_AT NUMBER }
enum ProjectV2OrderField { TITLE NUMBER UPDATED_AT CREATED_AT }
enum RepositoryOrderField { CREATED_AT UPDATED_AT PUSHED_AT NAME STARGAZERS }
enum RepositoryPrivacy { PUBLIC PRIVATE }
enum ProjectV2PermissionLevel { READ WRITE ADMIN }
enum IssueFieldOrderField { CREATED_AT NAME }
enum RefOrderField { TAG_COMMIT_DATE ALPHABETICAL }
enum ProjectV2WorkflowsOrderField { NAME NUMBER UPDATED_AT CREATED_AT }
enum ProjectV2ItemOrderField { POSITION }
enum ProjectV2FieldOrderField { POSITION CREATED_AT NAME }
enum ProjectV2ItemFieldValueOrderField { POSITION }
enum IssueDependencyOrderField { CREATED_AT DEPENDENCY_ADDED_AT }
enum RepositoryPermission { ADMIN MAINTAIN WRITE MODERATE TRIAGE_PLUS TRIAGE READ }
enum RepositoryVisibility { PRIVATE PUBLIC INTERNAL }
enum CommentAuthorAssociation { MEMBER OWNER MANNEQUIN COLLABORATOR CONTRIBUTOR FIRST_TIME_CONTRIBUTOR FIRST_TIMER NONE }
enum ReportedContentClassifiers { SPAM ABUSE OFF_TOPIC OUTDATED DUPLICATE RESOLVED LOW_QUALITY }
enum SearchType { ISSUE ISSUE_ADVANCED ISSUE_SEMANTIC ISSUE_HYBRID REPOSITORY USER DISCUSSION }
enum StatusState { EXPECTED ERROR FAILURE PENDING SUCCESS }
enum CheckStatusState { REQUESTED QUEUED IN_PROGRESS COMPLETED WAITING PENDING }
enum CheckConclusionState { ACTION_REQUIRED TIMED_OUT CANCELLED FAILURE SUCCESS NEUTRAL SKIPPED STARTUP_FAILURE STALE }
enum ProjectV2SingleSelectFieldOptionColor { GRAY BLUE GREEN YELLOW ORANGE RED PINK PURPLE }
enum ProjectV2FieldType { ASSIGNEES LINKED_PULL_REQUESTS REVIEWERS LABELS MILESTONE REPOSITORY TITLE TEXT SINGLE_SELECT MULTI_SELECT NUMBER DATE ITERATION TRACKS TRACKED_BY ISSUE_TYPE PARENT_ISSUE SUB_ISSUES_PROGRESS CREATED UPDATED CLOSED }
enum ProjectV2CustomFieldType { TEXT SINGLE_SELECT MULTI_SELECT NUMBER DATE ITERATION }
enum ProjectV2ItemType { ISSUE PULL_REQUEST DRAFT_ISSUE REDACTED }
enum IssueFieldDataType { TEXT SINGLE_SELECT MULTI_SELECT NUMBER DATE }
enum IssueTimelineItemsItemType { ISSUE_COMMENT CROSS_REFERENCED_EVENT ADDED_TO_PROJECT_EVENT ADDED_TO_PROJECT_V2_EVENT ASSIGNED_EVENT CLOSED_EVENT COMMENT_DELETED_EVENT CONNECTED_EVENT CONVERTED_FROM_DRAFT_EVENT CONVERTED_NOTE_TO_ISSUE_EVENT CONVERTED_TO_DISCUSSION_EVENT DEMILESTONED_EVENT DISCONNECTED_EVENT LABELED_EVENT LOCKED_EVENT MARKED_AS_DUPLICATE_EVENT MENTIONED_EVENT MILESTONED_EVENT MOVED_COLUMNS_IN_PROJECT_EVENT PINNED_EVENT PROJECT_V2_ITEM_STATUS_CHANGED_EVENT REFERENCED_EVENT REMOVED_FROM_PROJECT_EVENT REMOVED_FROM_PROJECT_V2_EVENT RENAMED_TITLE_EVENT REOPENED_EVENT SUBSCRIBED_EVENT TRANSFERRED_EVENT UNASSIGNED_EVENT UNLABELED_EVENT UNLOCKED_EVENT USER_BLOCKED_EVENT UNMARKED_AS_DUPLICATE_EVENT UNPINNED_EVENT UNSUBSCRIBED_EVENT ISSUE_COMMENT_PINNED_EVENT ISSUE_COMMENT_UNPINNED_EVENT ISSUE_TYPE_ADDED_EVENT ISSUE_TYPE_REMOVED_EVENT ISSUE_TYPE_CHANGED_EVENT ISSUE_FIELD_ADDED_EVENT ISSUE_FIELD_REMOVED_EVENT ISSUE_FIELD_CHANGED_EVENT SUB_ISSUE_ADDED_EVENT SUB_ISSUE_REMOVED_EVENT PARENT_ISSUE_ADDED_EVENT PARENT_ISSUE_REMOVED_EVENT BLOCKED_BY_ADDED_EVENT BLOCKING_ADDED_EVENT BLOCKED_BY_REMOVED_EVENT BLOCKING_REMOVED_EVENT }
enum PullRequestTimelineItemsItemType { PULL_REQUEST_COMMIT PULL_REQUEST_COMMIT_COMMENT_THREAD PULL_REQUEST_REVIEW PULL_REQUEST_REVIEW_THREAD PULL_REQUEST_REVISION_MARKER ADDED_TO_MERGE_QUEUE_EVENT ADDED_TO_STACK_EVENT ARCHIVED_EVENT AUTOMATIC_BASE_CHANGE_FAILED_EVENT AUTOMATIC_BASE_CHANGE_SUCCEEDED_EVENT AUTO_MERGE_DISABLED_EVENT AUTO_MERGE_ENABLED_EVENT AUTO_REBASE_ENABLED_EVENT AUTO_SQUASH_ENABLED_EVENT BASE_REF_CHANGED_EVENT BASE_REF_FORCE_PUSHED_EVENT BASE_REF_DELETED_EVENT CONVERT_TO_DRAFT_EVENT DEPLOYED_EVENT DEPLOYMENT_ENVIRONMENT_CHANGED_EVENT HEAD_REF_DELETED_EVENT HEAD_REF_FORCE_PUSHED_EVENT HEAD_REF_RESTORED_EVENT MERGED_EVENT READY_FOR_REVIEW_EVENT REMOVED_FROM_MERGE_QUEUE_EVENT REMOVED_FROM_STACK_EVENT REVIEW_DISMISSED_EVENT REVIEW_REQUESTED_EVENT REVIEW_REQUEST_REMOVED_EVENT UNARCHIVED_EVENT ISSUE_COMMENT CROSS_REFERENCED_EVENT ADDED_TO_PROJECT_EVENT ADDED_TO_PROJECT_V2_EVENT ASSIGNED_EVENT CLOSED_EVENT COMMENT_DELETED_EVENT CONNECTED_EVENT CONVERTED_FROM_DRAFT_EVENT CONVERTED_NOTE_TO_ISSUE_EVENT CONVERTED_TO_DISCUSSION_EVENT DEMILESTONED_EVENT DISCONNECTED_EVENT LABELED_EVENT LOCKED_EVENT MARKED_AS_DUPLICATE_EVENT MENTIONED_EVENT MILESTONED_EVENT MOVED_COLUMNS_IN_PROJECT_EVENT PINNED_EVENT PROJECT_V2_ITEM_STATUS_CHANGED_EVENT REFERENCED_EVENT REMOVED_FROM_PROJECT_EVENT REMOVED_FROM_PROJECT_V2_EVENT RENAMED_TITLE_EVENT REOPENED_EVENT SUBSCRIBED_EVENT TRANSFERRED_EVENT UNASSIGNED_EVENT UNLABELED_EVENT UNLOCKED_EVENT USER_BLOCKED_EVENT UNMARKED_AS_DUPLICATE_EVENT UNPINNED_EVENT UNSUBSCRIBED_EVENT ISSUE_COMMENT_PINNED_EVENT ISSUE_COMMENT_UNPINNED_EVENT ISSUE_TYPE_ADDED_EVENT ISSUE_TYPE_REMOVED_EVENT ISSUE_TYPE_CHANGED_EVENT ISSUE_FIELD_ADDED_EVENT ISSUE_FIELD_REMOVED_EVENT ISSUE_FIELD_CHANGED_EVENT SUB_ISSUE_ADDED_EVENT SUB_ISSUE_REMOVED_EVENT PARENT_ISSUE_ADDED_EVENT PARENT_ISSUE_REMOVED_EVENT BLOCKED_BY_ADDED_EVENT BLOCKING_ADDED_EVENT BLOCKED_BY_REMOVED_EVENT BLOCKING_REMOVED_EVENT }

input IssueOrder { field: IssueOrderField! direction: OrderDirection! }
input PullRequestOrder { field: PullRequestOrderField! direction: OrderDirection! }
input RepositoryOrder { field: RepositoryOrderField! direction: OrderDirection! }
input IssueFieldOrder { field: IssueFieldOrderField! direction: OrderDirection! }
input RefOrder { field: RefOrderField! direction: OrderDirection! }
input ProjectV2WorkflowOrder { field: ProjectV2WorkflowsOrderField! direction: OrderDirection! }
input IssueCommentOrder { field: IssueCommentOrderField! direction: OrderDirection! }
input LabelOrder { field: LabelOrderField! direction: OrderDirection! }
input MilestoneOrder { field: MilestoneOrderField! direction: OrderDirection! }
input ProjectV2Order { field: ProjectV2OrderField! direction: OrderDirection! }
input ProjectV2ItemOrder { field: ProjectV2ItemOrderField! direction: OrderDirection! }
input ProjectV2FieldOrder { field: ProjectV2FieldOrderField! direction: OrderDirection! }
input ProjectV2ItemFieldValueOrder { field: ProjectV2ItemFieldValueOrderField! direction: OrderDirection! }
input IssueDependencyOrder { field: IssueDependencyOrderField! direction: OrderDirection! }
input IssueFilters { assignee: String createdBy: String labels: [String!] mentioned: String milestone: String milestoneNumber: String states: [IssueState!] since: DateTime }

interface Node { id: ID! }
interface Actor { login: String! url: URI! resourcePath: URI! avatarUrl(size: Int): URI! }
interface UniformResourceLocatable { url: URI! resourcePath: URI! }
interface RepositoryOwner { id: ID! login: String! url: URI! resourcePath: URI! avatarUrl(size: Int): URI! repository(name: String!, followRenames: Boolean = true): Repository repositories(privacy: RepositoryPrivacy, orderBy: RepositoryOrder): RepositoryConnection! }
interface ProjectV2Owner { id: ID! projectV2(number: Int!): ProjectV2 projectsV2(query: String, orderBy: ProjectV2Order = { field: NUMBER, direction: DESC }, minPermissionLevel: ProjectV2PermissionLevel): ProjectV2Connection! }
interface Comment { id: ID! body: String! bodyText: String! author: Actor authorAssociation: CommentAuthorAssociation! createdAt: DateTime! updatedAt: DateTime! publishedAt: DateTime lastEditedAt: DateTime editor: Actor includesCreatedEdit: Boolean! viewerDidAuthor: Boolean! userContentEdits: UserContentEditConnection }
interface Labelable { labels(orderBy: LabelOrder = { field: CREATED_AT, direction: ASC }): LabelConnection }
interface Assignable { assignees: UserConnection! }
interface Closable { closed: Boolean! closedAt: DateTime }
interface GitObject { id: ID! oid: GitObjectID! abbreviatedOid: String! commitUrl: URI! repository: Repository! }
interface ProjectV2FieldCommon { id: ID! name: String! dataType: ProjectV2FieldType! databaseId: Int createdAt: DateTime! updatedAt: DateTime! project: ProjectV2! }
interface ProjectV2ItemFieldValueCommon { id: ID! field: ProjectV2FieldConfiguration! item: ProjectV2Item! createdAt: DateTime! updatedAt: DateTime! creator: Actor }

union IssueOrPullRequest = Issue | PullRequest
union ReferencedSubject = Issue | PullRequest
union ProjectV2ItemContent = DraftIssue | Issue | PullRequest
union ProjectV2FieldConfiguration = ProjectV2Field | ProjectV2IterationField | ProjectV2SingleSelectField
union ProjectV2ItemFieldValue = ProjectV2ItemFieldDateValue | ProjectV2ItemFieldIterationValue | ProjectV2ItemFieldLabelValue | ProjectV2ItemFieldMilestoneValue | ProjectV2ItemFieldNumberValue | ProjectV2ItemFieldPullRequestValue | ProjectV2ItemFieldRepositoryValue | ProjectV2ItemFieldReviewerValue | ProjectV2ItemFieldSingleSelectValue | ProjectV2ItemFieldTextValue | ProjectV2ItemFieldUserValue
union SearchResultItem = Issue | PullRequest | Repository | User | Organization
union Assignee = Bot | Organization | User
union RequestedReviewer = Bot | User
union Closer = Commit | PullRequest | ProjectV2
union StatusCheckRollupContext = CheckRun | StatusContext
union IssueFields = IssueFieldDate | IssueFieldNumber | IssueFieldSingleSelect | IssueFieldText
union IssueFieldValue = IssueFieldDateValue | IssueFieldNumberValue | IssueFieldSingleSelectValue | IssueFieldTextValue
union IssueTimelineItems = AddedToProjectV2Event | AssignedEvent | BlockedByAddedEvent | ClosedEvent | CrossReferencedEvent | IssueComment | LabeledEvent | ParentIssueAddedEvent | ProjectV2ItemStatusChangedEvent | RenamedTitleEvent | ReopenedEvent | SubIssueAddedEvent | UnassignedEvent | UnlabeledEvent
union PullRequestTimelineItems = AddedToProjectV2Event | AssignedEvent | ClosedEvent | ConvertToDraftEvent | IssueComment | LabeledEvent | MergedEvent | ProjectV2ItemStatusChangedEvent | PullRequestCommit | PullRequestReview | ReadyForReviewEvent | RenamedTitleEvent | ReopenedEvent | UnassignedEvent | UnlabeledEvent

connection Repository
connection User
connection Label
connection Issue
connection PullRequest
connection IssueComment
connection UserContentEdit
connection Milestone
connection Ref
connection ProjectV2
connection ProjectV2Item
connection ProjectV2FieldConfiguration
connection ProjectV2ItemFieldValue
connection ProjectV2Workflow
connection PullRequestReview
connection PullRequestReviewThread
connection PullRequestReviewComment
connection PullRequestChangedFile
connection PullRequestCommit
connection ReviewRequest
connection IssueTimelineItems
connection PullRequestTimelineItems
connection StatusCheckRollupContext
connection IssueFields
connection IssueFieldValue
connection LinkedBranch
connection Commit

type PageInfo { hasNextPage: Boolean! hasPreviousPage: Boolean! startCursor: String endCursor: String }
type SearchResultItemConnection { nodes: [SearchResultItem] edges: [SearchResultItemEdge] issueCount: Int! repositoryCount: Int! userCount: Int! discussionCount: Int! pageInfo: PageInfo! }
type SearchResultItemEdge { node: SearchResultItem cursor: String! }

type User implements Node & Actor & RepositoryOwner & ProjectV2Owner & UniformResourceLocatable {
  id: ID! databaseId: Int login: String! name: String email: String! bio: String url: URI! resourcePath: URI! avatarUrl(size: Int): URI! createdAt: DateTime! isViewer: Boolean!
  repository(name: String!, followRenames: Boolean = true): Repository repositories(privacy: RepositoryPrivacy, orderBy: RepositoryOrder): RepositoryConnection!
  projectV2(number: Int!): ProjectV2 projectsV2(query: String, orderBy: ProjectV2Order = { field: NUMBER, direction: DESC }, minPermissionLevel: ProjectV2PermissionLevel): ProjectV2Connection!
}
type Organization implements Node & Actor & RepositoryOwner & ProjectV2Owner & UniformResourceLocatable {
  id: ID! databaseId: Int login: String! name: String url: URI! resourcePath: URI! avatarUrl(size: Int): URI! createdAt: DateTime!
  repository(name: String!, followRenames: Boolean = true): Repository repositories(privacy: RepositoryPrivacy, orderBy: RepositoryOrder): RepositoryConnection!
  projectV2(number: Int!): ProjectV2 projectsV2(query: String, orderBy: ProjectV2Order = { field: NUMBER, direction: DESC }, minPermissionLevel: ProjectV2PermissionLevel): ProjectV2Connection!
  issueFields(orderBy: IssueFieldOrder): IssueFieldsConnection
}
type Bot implements Node & Actor & UniformResourceLocatable { id: ID! databaseId: Int login: String! url: URI! resourcePath: URI! avatarUrl(size: Int): URI! createdAt: DateTime! }

type RateLimit { limit: Int! cost: Int! remaining: Int! used: Int! resetAt: DateTime! nodeCount: Int! }

type Query {
  viewer: User!
  repository(owner: String!, name: String!, followRenames: Boolean = true): Repository
  repositoryOwner(login: String!): RepositoryOwner
  organization(login: String!): Organization
  user(login: String!): User
  node(id: ID!): Node
  nodes(ids: [ID!]!): [Node]!
  resource(url: URI!): UniformResourceLocatable
  rateLimit(dryRun: Boolean = false): RateLimit
  search(query: String!, type: SearchType!): SearchResultItemConnection!
}

type Repository implements Node & UniformResourceLocatable {
  id: ID! databaseId: Int name: String! nameWithOwner: String! owner: RepositoryOwner! url: URI! resourcePath: URI! sshUrl: GitSSHRemote! description: String
  isPrivate: Boolean! isArchived: Boolean! isFork: Boolean! isEmpty: Boolean! visibility: RepositoryVisibility! viewerPermission: RepositoryPermission
  hasIssuesEnabled: Boolean! hasProjectsEnabled: Boolean! createdAt: DateTime! updatedAt: DateTime! pushedAt: DateTime
  mergeCommitAllowed: Boolean! squashMergeAllowed: Boolean! rebaseMergeAllowed: Boolean! deleteBranchOnMerge: Boolean! autoMergeAllowed: Boolean!
  defaultBranchRef: Ref
  ref(qualifiedName: String!): Ref
  refs(refPrefix: String!, query: String, orderBy: RefOrder): RefConnection
  object(expression: String, oid: GitObjectID): GitObject
  issue(number: Int!): Issue
  pullRequest(number: Int!): PullRequest
  issueOrPullRequest(number: Int!): IssueOrPullRequest
  issues(states: [IssueState!], labels: [String!], orderBy: IssueOrder, filterBy: IssueFilters): IssueConnection!
  pullRequests(states: [PullRequestState!], labels: [String!], headRefName: String, baseRefName: String, orderBy: IssueOrder): PullRequestConnection!
  labels(query: String, orderBy: LabelOrder = { field: CREATED_AT, direction: ASC }): LabelConnection
  label(name: String!): Label
  milestones(states: [MilestoneState!], orderBy: MilestoneOrder, query: String): MilestoneConnection
  milestone(number: Int!): Milestone
  assignableUsers(query: String): UserConnection!
  mentionableUsers(query: String): UserConnection!
  projectV2(number: Int!): ProjectV2
  projectsV2(query: String, orderBy: ProjectV2Order = { field: NUMBER, direction: DESC }, minPermissionLevel: ProjectV2PermissionLevel): ProjectV2Connection!
}

type Label implements Node { id: ID! name: String! color: String! description: String isDefault: Boolean! url: URI! resourcePath: URI! createdAt: DateTime updatedAt: DateTime repository: Repository! issues(states: [IssueState!]): IssueConnection! }
type Milestone implements Node { id: ID! number: Int! title: String! description: String dueOn: DateTime state: MilestoneState! url: URI! resourcePath: URI! createdAt: DateTime! updatedAt: DateTime! closed: Boolean! closedAt: DateTime creator: Actor repository: Repository! }
type IssueType implements Node { id: ID! name: String! }

type Issue implements Node & Comment & Labelable & Assignable & Closable & UniformResourceLocatable {
  id: ID! databaseId: Int fullDatabaseId: BigInt number: Int! title: String! body: String! bodyText: String! state: IssueState! stateReason(enableDuplicate: Boolean = false): IssueStateReason
  url: URI! resourcePath: URI! createdAt: DateTime! updatedAt: DateTime! publishedAt: DateTime closedAt: DateTime closed: Boolean!
  author: Actor editor: Actor lastEditedAt: DateTime includesCreatedEdit: Boolean! authorAssociation: CommentAuthorAssociation! viewerDidAuthor: Boolean! viewerCanUpdate: Boolean! locked: Boolean! isPinned: Boolean
  repository: Repository! milestone: Milestone issueType: IssueType
  assignees: UserConnection!
  labels(orderBy: LabelOrder = { field: CREATED_AT, direction: ASC }): LabelConnection
  comments(orderBy: IssueCommentOrder): IssueCommentConnection!
  userContentEdits: UserContentEditConnection
  timelineItems(itemTypes: [IssueTimelineItemsItemType!], since: DateTime, skip: Int): IssueTimelineItemsConnection!
  projectItems(includeArchived: Boolean = true): ProjectV2ItemConnection
  projectsV2(query: String, orderBy: ProjectV2Order, minPermissionLevel: ProjectV2PermissionLevel): ProjectV2Connection!
  projectV2(number: Int!): ProjectV2
  parent: Issue
  subIssues: IssueConnection!
  subIssuesSummary: SubIssuesSummary!
  blockedBy(orderBy: IssueDependencyOrder): IssueConnection!
  blocking(orderBy: IssueDependencyOrder): IssueConnection!
  issueDependenciesSummary: IssueDependenciesSummary!
  issueFieldValues: IssueFieldValueConnection
  closedByPullRequestsReferences(includeClosedPrs: Boolean = false, orderByState: Boolean, userLinkedOnly: Boolean): PullRequestConnection
  linkedBranches: LinkedBranchConnection!
}
type SubIssuesSummary { total: Int! completed: Int! percentCompleted: Int! }
type IssueDependenciesSummary { blockedBy: Int! totalBlockedBy: Int! blocking: Int! totalBlocking: Int! }
type LinkedBranch implements Node { id: ID! ref: Ref }

type IssueComment implements Node & Comment {
  id: ID! databaseId: Int fullDatabaseId: BigInt body: String! bodyText: String! author: Actor authorAssociation: CommentAuthorAssociation! createdAt: DateTime! updatedAt: DateTime! publishedAt: DateTime
  lastEditedAt: DateTime editor: Actor includesCreatedEdit: Boolean! isMinimized: Boolean! minimizedReason: String url: URI! resourcePath: URI! viewerDidAuthor: Boolean! viewerCanUpdate: Boolean!
  issue: Issue! pullRequest: PullRequest repository: Repository! userContentEdits: UserContentEditConnection
}
type UserContentEdit implements Node { id: ID! createdAt: DateTime! editedAt: DateTime! updatedAt: DateTime! editor: Actor diff: String deletedAt: DateTime deletedBy: Actor }

type PullRequest implements Node & Comment & Labelable & Assignable & Closable & UniformResourceLocatable {
  id: ID! databaseId: Int fullDatabaseId: BigInt number: Int! title: String! body: String! bodyText: String! state: PullRequestState! url: URI! resourcePath: URI!
  createdAt: DateTime! updatedAt: DateTime! publishedAt: DateTime closedAt: DateTime mergedAt: DateTime closed: Boolean! merged: Boolean! isDraft: Boolean! locked: Boolean!
  author: Actor editor: Actor lastEditedAt: DateTime includesCreatedEdit: Boolean! authorAssociation: CommentAuthorAssociation! viewerDidAuthor: Boolean! viewerCanUpdate: Boolean!
  repository: Repository! headRepository: Repository headRepositoryOwner: RepositoryOwner baseRepository: Repository isCrossRepository: Boolean!
  headRefName: String! headRefOid: GitObjectID! baseRefName: String! baseRefOid: GitObjectID! headRef: Ref baseRef: Ref
  additions: Int! deletions: Int! changedFiles: Int!
  mergeable: MergeableState! mergeStateStatus: MergeStateStatus! canBeRebased: Boolean! maintainerCanModify: Boolean! mergeCommit: Commit potentialMergeCommit: Commit mergedBy: Actor
  reviewDecision: PullRequestReviewDecision milestone: Milestone
  assignees: UserConnection!
  labels(orderBy: LabelOrder = { field: CREATED_AT, direction: ASC }): LabelConnection
  comments(orderBy: IssueCommentOrder): IssueCommentConnection!
  userContentEdits: UserContentEditConnection
  reviews(states: [PullRequestReviewState!], author: String): PullRequestReviewConnection
  latestReviews: PullRequestReviewConnection
  latestOpinionatedReviews(writersOnly: Boolean = false): PullRequestReviewConnection
  reviewThreads: PullRequestReviewThreadConnection!
  reviewRequests: ReviewRequestConnection
  commits: PullRequestCommitConnection!
  files: PullRequestChangedFileConnection
  closingIssuesReferences(userLinkedOnly: Boolean = false, orderBy: IssueOrder): IssueConnection
  timelineItems(itemTypes: [PullRequestTimelineItemsItemType!], since: DateTime, skip: Int): PullRequestTimelineItemsConnection!
  projectItems(includeArchived: Boolean = true): ProjectV2ItemConnection
  projectsV2(query: String, orderBy: ProjectV2Order, minPermissionLevel: ProjectV2PermissionLevel): ProjectV2Connection!
  projectV2(number: Int!): ProjectV2
  statusCheckRollup: StatusCheckRollup
  autoMergeRequest: AutoMergeRequest
}
type AutoMergeRequest { enabledAt: DateTime }
type Ref implements Node { id: ID! name: String! prefix: String! target: GitObject repository: Repository! associatedPullRequests(states: [PullRequestState!], headRefName: String, baseRefName: String, labels: [String!], orderBy: IssueOrder): PullRequestConnection! }
type GitActor { name: String email: String date: GitTimestamp user: User }
type Commit implements Node & GitObject & UniformResourceLocatable {
  id: ID! oid: GitObjectID! abbreviatedOid: String! message: String! messageHeadline: String! messageBody: String! committedDate: DateTime! authoredDate: DateTime! url: URI! resourcePath: URI! commitUrl: URI!
  author: GitActor committer: GitActor repository: Repository! statusCheckRollup: StatusCheckRollup parents: CommitConnection!
}
type StatusCheckRollup { state: StatusState! contexts: StatusCheckRollupContextConnection! }
type CheckRun implements Node { id: ID! name: String! status: CheckStatusState! conclusion: CheckConclusionState detailsUrl: URI startedAt: DateTime completedAt: DateTime }
type StatusContext implements Node { id: ID! context: String! state: StatusState! targetUrl: URI description: String createdAt: DateTime! }

type PullRequestReview implements Node & Comment {
  id: ID! databaseId: Int fullDatabaseId: BigInt body: String! bodyText: String! state: PullRequestReviewState! submittedAt: DateTime createdAt: DateTime! updatedAt: DateTime! publishedAt: DateTime
  author: Actor authorAssociation: CommentAuthorAssociation! lastEditedAt: DateTime editor: Actor includesCreatedEdit: Boolean! viewerDidAuthor: Boolean! userContentEdits: UserContentEditConnection
  commit: Commit url: URI! resourcePath: URI! comments: PullRequestReviewCommentConnection! pullRequest: PullRequest! repository: Repository!
}
type PullRequestReviewThread implements Node {
  id: ID! isResolved: Boolean! isOutdated: Boolean! isCollapsed: Boolean! path: String! line: Int startLine: Int originalLine: Int originalStartLine: Int diffSide: DiffSide! startDiffSide: DiffSide subjectType: PullRequestReviewThreadSubjectType!
  resolvedBy: User viewerCanResolve: Boolean! viewerCanUnresolve: Boolean! viewerCanReply: Boolean! comments(skip: Int): PullRequestReviewCommentConnection! pullRequest: PullRequest! repository: Repository!
}
type PullRequestReviewComment implements Node & Comment {
  id: ID! databaseId: Int fullDatabaseId: BigInt body: String! bodyText: String! author: Actor authorAssociation: CommentAuthorAssociation! createdAt: DateTime! updatedAt: DateTime! publishedAt: DateTime
  lastEditedAt: DateTime editor: Actor includesCreatedEdit: Boolean! viewerDidAuthor: Boolean! userContentEdits: UserContentEditConnection isMinimized: Boolean! minimizedReason: String
  path: String! line: Int originalLine: Int startLine: Int originalStartLine: Int diffHunk: String! url: URI! resourcePath: URI! outdated: Boolean! state: PullRequestReviewCommentState! subjectType: PullRequestReviewThreadSubjectType!
  replyTo: PullRequestReviewComment pullRequestReview: PullRequestReview commit: Commit originalCommit: Commit pullRequest: PullRequest! repository: Repository!
}
type PullRequestChangedFile { path: String! additions: Int! deletions: Int! changeType: PatchStatus! }
type PullRequestCommit implements Node { id: ID! commit: Commit! url: URI! resourcePath: URI! pullRequest: PullRequest! }
type ReviewRequest implements Node { id: ID! requestedReviewer: RequestedReviewer asCodeOwner: Boolean! }

type ProjectV2 implements Node {
  id: ID! databaseId: Int fullDatabaseId: BigInt number: Int! title: String! shortDescription: String readme: String public: Boolean! closed: Boolean! closedAt: DateTime createdAt: DateTime! updatedAt: DateTime!
  url: URI! resourcePath: URI! owner: ProjectV2Owner! creator: Actor viewerCanUpdate: Boolean! template: Boolean!
  field(name: String!): ProjectV2FieldConfiguration
  fields(orderBy: ProjectV2FieldOrder): ProjectV2FieldConfigurationConnection!
  items(orderBy: ProjectV2ItemOrder, query: String): ProjectV2ItemConnection!
  repositories(orderBy: RepositoryOrder): RepositoryConnection!
  workflows(orderBy: ProjectV2WorkflowOrder): ProjectV2WorkflowConnection!
  workflow(number: Int!): ProjectV2Workflow
}
type ProjectV2Workflow implements Node { id: ID! name: String! number: Int! enabled: Boolean! }
type ProjectV2Field implements Node & ProjectV2FieldCommon { id: ID! name: String! dataType: ProjectV2FieldType! databaseId: Int createdAt: DateTime! updatedAt: DateTime! project: ProjectV2! }
type ProjectV2IterationField implements Node & ProjectV2FieldCommon { id: ID! name: String! dataType: ProjectV2FieldType! databaseId: Int createdAt: DateTime! updatedAt: DateTime! project: ProjectV2! }
type ProjectV2SingleSelectField implements Node & ProjectV2FieldCommon { id: ID! name: String! dataType: ProjectV2FieldType! databaseId: Int createdAt: DateTime! updatedAt: DateTime! project: ProjectV2! options(names: [String!]): [ProjectV2SingleSelectFieldOption!]! }
type ProjectV2SingleSelectFieldOption { id: String! name: String! nameHTML: String! color: ProjectV2SingleSelectFieldOptionColor! description: String! descriptionHTML: String! }
type ProjectV2Item implements Node {
  id: ID! databaseId: Int fullDatabaseId: BigInt type: ProjectV2ItemType! isArchived: Boolean! createdAt: DateTime! updatedAt: DateTime! creator: Actor project: ProjectV2! content: ProjectV2ItemContent
  fieldValueByName(name: String!): ProjectV2ItemFieldValue
  fieldValues(orderBy: ProjectV2ItemFieldValueOrder): ProjectV2ItemFieldValueConnection!
}
type DraftIssue implements Node { id: ID! title: String! body: String! bodyText: String! createdAt: DateTime! updatedAt: DateTime! creator: Actor assignees: UserConnection! }
type ProjectV2ItemFieldSingleSelectValue implements Node & ProjectV2ItemFieldValueCommon { id: ID! field: ProjectV2FieldConfiguration! item: ProjectV2Item! createdAt: DateTime! updatedAt: DateTime! creator: Actor name: String nameHTML: String optionId: String color: ProjectV2SingleSelectFieldOptionColor! description: String descriptionHTML: String }
type ProjectV2ItemFieldTextValue implements Node & ProjectV2ItemFieldValueCommon { id: ID! field: ProjectV2FieldConfiguration! item: ProjectV2Item! createdAt: DateTime! updatedAt: DateTime! creator: Actor text: String }
type ProjectV2ItemFieldNumberValue implements Node & ProjectV2ItemFieldValueCommon { id: ID! field: ProjectV2FieldConfiguration! item: ProjectV2Item! createdAt: DateTime! updatedAt: DateTime! creator: Actor number: Float }
type ProjectV2ItemFieldDateValue implements Node & ProjectV2ItemFieldValueCommon { id: ID! field: ProjectV2FieldConfiguration! item: ProjectV2Item! createdAt: DateTime! updatedAt: DateTime! creator: Actor date: Date }
type ProjectV2ItemFieldIterationValue implements Node & ProjectV2ItemFieldValueCommon { id: ID! field: ProjectV2FieldConfiguration! item: ProjectV2Item! createdAt: DateTime! updatedAt: DateTime! creator: Actor title: String! iterationId: String! }
type ProjectV2ItemFieldRepositoryValue { field: ProjectV2FieldConfiguration! repository: Repository }
type ProjectV2ItemFieldLabelValue { field: ProjectV2FieldConfiguration! labels: LabelConnection }
type ProjectV2ItemFieldUserValue { field: ProjectV2FieldConfiguration! users: UserConnection }
type ProjectV2ItemFieldMilestoneValue { field: ProjectV2FieldConfiguration! milestone: Milestone }
type ProjectV2ItemFieldPullRequestValue { field: ProjectV2FieldConfiguration! pullRequests(orderBy: PullRequestOrder): PullRequestConnection }
type ProjectV2ItemFieldReviewerValue { field: ProjectV2FieldConfiguration! }

type IssueFieldDate implements Node { id: ID! name: String! description: String dataType: IssueFieldDataType! }
type IssueFieldNumber implements Node { id: ID! name: String! description: String dataType: IssueFieldDataType! }
type IssueFieldSingleSelect implements Node { id: ID! name: String! description: String dataType: IssueFieldDataType! }
type IssueFieldText implements Node { id: ID! name: String! description: String dataType: IssueFieldDataType! }
type IssueFieldDateValue implements Node { id: ID! value: String! field: IssueFields }
type IssueFieldNumberValue implements Node { id: ID! value: Float! field: IssueFields }
type IssueFieldSingleSelectValue implements Node { id: ID! value: String! name: String! optionId: String field: IssueFields }
type IssueFieldTextValue implements Node { id: ID! value: String! field: IssueFields }

type AddedToProjectV2Event implements Node { id: ID! createdAt: DateTime! actor: Actor project: ProjectV2 }
type AssignedEvent implements Node { id: ID! createdAt: DateTime! actor: Actor assignee: Assignee }
type UnassignedEvent implements Node { id: ID! createdAt: DateTime! actor: Actor assignee: Assignee }
type BlockedByAddedEvent implements Node { id: ID! createdAt: DateTime! actor: Actor blockingIssue: Issue }
type ClosedEvent implements Node { id: ID! createdAt: DateTime! actor: Actor stateReason: IssueStateReason closer: Closer }
type ReopenedEvent implements Node { id: ID! createdAt: DateTime! actor: Actor stateReason: IssueStateReason }
type ConvertToDraftEvent implements Node { id: ID! createdAt: DateTime! actor: Actor }
type ReadyForReviewEvent implements Node { id: ID! createdAt: DateTime! actor: Actor }
type CrossReferencedEvent implements Node { id: ID! createdAt: DateTime! actor: Actor source: ReferencedSubject! }
type LabeledEvent implements Node { id: ID! createdAt: DateTime! actor: Actor label: Label! }
type UnlabeledEvent implements Node { id: ID! createdAt: DateTime! actor: Actor label: Label! }
type MergedEvent implements Node { id: ID! createdAt: DateTime! actor: Actor commit: Commit mergeRefName: String! }
type ParentIssueAddedEvent implements Node { id: ID! createdAt: DateTime! actor: Actor parent: Issue }
type SubIssueAddedEvent implements Node { id: ID! createdAt: DateTime! actor: Actor subIssue: Issue }
type RenamedTitleEvent implements Node { id: ID! createdAt: DateTime! actor: Actor previousTitle: String! currentTitle: String! }
type ProjectV2ItemStatusChangedEvent implements Node { id: ID! createdAt: DateTime! actor: Actor previousStatus: String! status: String! project: ProjectV2 }

input AddCommentInput { subjectId: ID! body: String! }
input UpdateIssueCommentInput { id: ID! body: String! }
input DeleteIssueCommentInput { id: ID! }
input CreateIssueInput { repositoryId: ID! title: String! body: String assigneeIds: [ID!] labelIds: [ID!] milestoneId: ID projectV2Ids: [ID!] parentIssueId: ID }
input UpdateIssueInput { id: ID! title: String body: String state: IssueState assigneeIds: [ID!] labelIds: [ID!] milestoneId: ID }
input CloseIssueInput { issueId: ID! stateReason: IssueClosedStateReason duplicateIssueId: ID }
input ReopenIssueInput { issueId: ID! }
input AddSubIssueInput { issueId: ID! subIssueId: ID subIssueUrl: String replaceParent: Boolean }
input RemoveSubIssueInput { issueId: ID! subIssueId: ID! }
input ReprioritizeSubIssueInput { issueId: ID! subIssueId: ID! afterId: ID beforeId: ID }
input AddBlockedByInput { issueId: ID! blockingIssueId: ID! }
input RemoveBlockedByInput { issueId: ID! blockingIssueId: ID! }
input AddLabelsToLabelableInput { labelableId: ID! labelIds: [ID!] }
input RemoveLabelsFromLabelableInput { labelableId: ID! labelIds: [ID!]! }
input ClearLabelsFromLabelableInput { labelableId: ID! }
input CreateLabelInput { repositoryId: ID! name: String! color: String! description: String }
input UpdateLabelInput { id: ID! name: String color: String description: String }
input DeleteLabelInput { id: ID! }
input AddAssigneesToAssignableInput { assignableId: ID! assigneeIds: [ID!] }
input RemoveAssigneesFromAssignableInput { assignableId: ID! assigneeIds: [ID!]! }
input CreatePullRequestInput { repositoryId: ID! baseRefName: String! headRefName: String! title: String! body: String draft: Boolean maintainerCanModify: Boolean headRepositoryId: ID }
input UpdatePullRequestInput { pullRequestId: ID! title: String body: String baseRefName: String state: PullRequestUpdateState assigneeIds: [ID!] labelIds: [ID!] milestoneId: ID maintainerCanModify: Boolean }
input MarkPullRequestReadyForReviewInput { pullRequestId: ID! }
input ConvertPullRequestToDraftInput { pullRequestId: ID! }
input ClosePullRequestInput { pullRequestId: ID! }
input ReopenPullRequestInput { pullRequestId: ID! }
input MergePullRequestInput { pullRequestId: ID! commitHeadline: String commitBody: String expectedHeadOid: GitObjectID mergeMethod: PullRequestMergeMethod authorEmail: String }
input DraftPullRequestReviewThread { path: String line: Int side: DiffSide startLine: Int startSide: DiffSide body: String! }
input DraftPullRequestReviewComment { path: String! position: Int! body: String! }
input AddPullRequestReviewInput { pullRequestId: ID! commitOID: GitObjectID body: String event: PullRequestReviewEvent comments: [DraftPullRequestReviewComment] threads: [DraftPullRequestReviewThread] }
input SubmitPullRequestReviewInput { pullRequestReviewId: ID pullRequestId: ID event: PullRequestReviewEvent! body: String }
input AddPullRequestReviewThreadInput { pullRequestId: ID pullRequestReviewId: ID path: String body: String! line: Int side: DiffSide startLine: Int startSide: DiffSide subjectType: PullRequestReviewThreadSubjectType }
input AddPullRequestReviewThreadReplyInput { pullRequestReviewThreadId: ID! body: String! pullRequestReviewId: ID }
input AddPullRequestReviewCommentInput { pullRequestId: ID pullRequestReviewId: ID body: String inReplyTo: ID path: String position: Int commitOID: GitObjectID }
input UpdatePullRequestReviewCommentInput { pullRequestReviewCommentId: ID! body: String! }
input ResolveReviewThreadInput { threadId: ID! }
input UnresolveReviewThreadInput { threadId: ID! }
input CreateProjectV2Input { ownerId: ID! title: String! repositoryId: ID teamId: ID }
input UpdateProjectV2Input { projectId: ID! title: String shortDescription: String readme: String public: Boolean closed: Boolean }
input LinkProjectV2ToRepositoryInput { projectId: ID! repositoryId: ID! }
input UnlinkProjectV2FromRepositoryInput { projectId: ID! repositoryId: ID! }
input AddProjectV2ItemByIdInput { projectId: ID! contentId: ID! }
input AddProjectV2DraftIssueInput { projectId: ID! title: String! body: String assigneeIds: [ID!] }
input ProjectV2FieldValue { text: String number: Float date: Date singleSelectOptionId: String iterationId: String }
input UpdateProjectV2ItemFieldValueInput { projectId: ID! itemId: ID! fieldId: ID! value: ProjectV2FieldValue! }
input ClearProjectV2ItemFieldValueInput { projectId: ID! itemId: ID! fieldId: ID! }
input ProjectV2SingleSelectFieldOptionInput { id: String name: String! color: ProjectV2SingleSelectFieldOptionColor! description: String! }
input UpdateProjectV2FieldInput { fieldId: ID! name: String singleSelectOptions: [ProjectV2SingleSelectFieldOptionInput!] }
input CreateProjectV2FieldInput { projectId: ID! dataType: ProjectV2CustomFieldType! name: String! singleSelectOptions: [ProjectV2SingleSelectFieldOptionInput!] }
input DeleteProjectV2ItemInput { projectId: ID! itemId: ID! }
input UpdateProjectV2ItemPositionInput { projectId: ID! itemId: ID! afterId: ID }
input ArchiveProjectV2ItemInput { projectId: ID! itemId: ID! }
input UnarchiveProjectV2ItemInput { projectId: ID! itemId: ID! }
input IssueFieldCreateOrUpdateInput { fieldId: ID! textValue: String numberValue: Float dateValue: String singleSelectOptionId: ID delete: Boolean }
input SetIssueFieldValueInput { issueId: ID! issueFields: [IssueFieldCreateOrUpdateInput!]! }
input CreateLinkedBranchInput { issueId: ID! oid: GitObjectID! name: String repositoryId: ID }

type AddCommentPayload { commentEdge: IssueCommentEdge subject: Node }
type UpdateIssueCommentPayload { issueComment: IssueComment }
type DeleteIssueCommentPayload { clientMutationId: String }
type CreateIssuePayload { issue: Issue }
type UpdateIssuePayload { issue: Issue actor: Actor }
type CloseIssuePayload { issue: Issue }
type ReopenIssuePayload { issue: Issue }
type AddSubIssuePayload { issue: Issue subIssue: Issue }
type RemoveSubIssuePayload { issue: Issue subIssue: Issue }
type ReprioritizeSubIssuePayload { issue: Issue }
type AddBlockedByPayload { issue: Issue blockingIssue: Issue }
type RemoveBlockedByPayload { issue: Issue blockingIssue: Issue }
type AddLabelsToLabelablePayload { labelable: Labelable }
type RemoveLabelsFromLabelablePayload { labelable: Labelable }
type ClearLabelsFromLabelablePayload { labelable: Labelable }
type CreateLabelPayload { label: Label }
type UpdateLabelPayload { label: Label }
type DeleteLabelPayload { clientMutationId: String }
type AddAssigneesToAssignablePayload { assignable: Assignable }
type RemoveAssigneesFromAssignablePayload { assignable: Assignable }
type CreatePullRequestPayload { pullRequest: PullRequest }
type UpdatePullRequestPayload { pullRequest: PullRequest actor: Actor }
type MarkPullRequestReadyForReviewPayload { pullRequest: PullRequest }
type ConvertPullRequestToDraftPayload { pullRequest: PullRequest }
type ClosePullRequestPayload { pullRequest: PullRequest }
type ReopenPullRequestPayload { pullRequest: PullRequest }
type MergePullRequestPayload { pullRequest: PullRequest actor: Actor }
type AddPullRequestReviewPayload { pullRequestReview: PullRequestReview reviewEdge: PullRequestReviewEdge }
type SubmitPullRequestReviewPayload { pullRequestReview: PullRequestReview }
type AddPullRequestReviewThreadPayload { thread: PullRequestReviewThread }
type AddPullRequestReviewThreadReplyPayload { comment: PullRequestReviewComment }
type AddPullRequestReviewCommentPayload { comment: PullRequestReviewComment }
type UpdatePullRequestReviewCommentPayload { pullRequestReviewComment: PullRequestReviewComment }
type ResolveReviewThreadPayload { thread: PullRequestReviewThread }
type UnresolveReviewThreadPayload { thread: PullRequestReviewThread }
type CreateProjectV2Payload { projectV2: ProjectV2 }
type UpdateProjectV2Payload { projectV2: ProjectV2 }
type LinkProjectV2ToRepositoryPayload { repository: Repository }
type UnlinkProjectV2FromRepositoryPayload { repository: Repository }
type AddProjectV2ItemByIdPayload { item: ProjectV2Item }
type AddProjectV2DraftIssuePayload { projectItem: ProjectV2Item }
type UpdateProjectV2ItemFieldValuePayload { projectV2Item: ProjectV2Item }
type ClearProjectV2ItemFieldValuePayload { projectV2Item: ProjectV2Item }
type UpdateProjectV2FieldPayload { projectV2Field: ProjectV2FieldConfiguration }
type CreateProjectV2FieldPayload { projectV2Field: ProjectV2FieldConfiguration }
type DeleteProjectV2ItemPayload { deletedItemId: ID }
type UpdateProjectV2ItemPositionPayload { items: ProjectV2ItemConnection }
type ArchiveProjectV2ItemPayload { item: ProjectV2Item }
type UnarchiveProjectV2ItemPayload { item: ProjectV2Item }
type SetIssueFieldValuePayload { issue: Issue }
type CreateLinkedBranchPayload { issue: Issue linkedBranch: LinkedBranch }
`;

const MUTATIONS = [
  "addComment", "updateIssueComment", "deleteIssueComment", "createIssue", "updateIssue", "closeIssue", "reopenIssue", "addSubIssue", "removeSubIssue", "reprioritizeSubIssue", "addBlockedBy", "removeBlockedBy",
  "addLabelsToLabelable", "removeLabelsFromLabelable", "clearLabelsFromLabelable", "createLabel", "updateLabel", "deleteLabel", "addAssigneesToAssignable", "removeAssigneesFromAssignable",
  "createPullRequest", "updatePullRequest", "markPullRequestReadyForReview", "convertPullRequestToDraft", "closePullRequest", "reopenPullRequest", "mergePullRequest",
  "addPullRequestReview", "submitPullRequestReview", "addPullRequestReviewThread", "addPullRequestReviewThreadReply", "addPullRequestReviewComment", "updatePullRequestReviewComment", "resolveReviewThread", "unresolveReviewThread",
  "createProjectV2", "updateProjectV2", "linkProjectV2ToRepository", "unlinkProjectV2FromRepository", "addProjectV2ItemById", "addProjectV2DraftIssue", "updateProjectV2ItemFieldValue", "clearProjectV2ItemFieldValue",
  "updateProjectV2Field", "createProjectV2Field", "deleteProjectV2Item", "updateProjectV2ItemPosition", "archiveProjectV2Item", "unarchiveProjectV2Item", "setIssueFieldValue", "createLinkedBranch",
];
const upper = (name) => name[0].toUpperCase() + name.slice(1);

/** Das Schema samt Änderungen; jede Eingabe und Antwort trägt wie bei GitHub eine clientMutationId. */
export function buildSchema() {
  const mutation = `type Mutation { ${MUTATIONS.map((name) => `${name}(input: ${upper(name)}Input!): ${upper(name)}Payload`).join("\n")} }`;
  const schema = parseSchema(`${SDL}\n${mutation}`);
  for (const name of MUTATIONS) {
    schema.types.get(`${upper(name)}Input`).fields.clientMutationId = { type: { name: "String" } };
    schema.types.get(`${upper(name)}Payload`).fields.clientMutationId = { type: { name: "String" }, args: {} };
  }
  return schema;
}

let fields = null;
/** Ob GitHub ein Feld kennt, das hier nicht gebaut ist. */
export function known(type, field) {
  if (!fields) {
    try { fields = JSON.parse(fs.readFileSync(new URL("./known-fields.json", import.meta.url), "utf8")); }
    catch { fields = {}; }
  }
  return Boolean(fields[type]?.split(" ").includes(field));
}

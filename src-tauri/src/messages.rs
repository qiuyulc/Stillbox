use serde::Serialize;

/// The same wire format is used for command errors, status, warnings and events.
/// Only nested messages are translated. Names and system details are literal data.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "code", content = "params", rename_all = "snake_case")]
pub(crate) enum Message {
    // app_preferences
    InvalidShortcut,
    DuplicateShortcut,
    PreferencesReadFailed,
    PreferencesInvalid,
    PreferencesUnsupported,
    PreferencesDirectoryInvalid,
    PreferencesDirectoryCreateFailed,
    PreferencesSaveFailed,
    PreferencesUnchanged,
    PreferencesUnavailable,

    // backup_commands
    VaultUnavailable,
    BackupRepositoryChanged,
    BackgroundBackupCompleted,
    BackupFailed,
    BackupRestoreFailed,

    // file_operations
    InvalidDataDirectory,
    ImportLink,
    ImportRepository,
    ImportOverlap,
    EncryptedCopySaveFailed {
        detail: String,
    },
    OriginalLocationChanged,
    CopyUnconfirmed,
    OriginalReplaced,
    OriginalChanged,
    TrashUnconfirmed,
    OriginalUnreadable,
    OriginalLinkOrVolume,
    OriginalTooDeep,
    OriginalFolderUnreadable,
    OriginalFolderChanged,
    OriginalMismatch,
    OriginalTypeChanged,
    ImportContainsLink,
    ImportNameInvalid,
    ImportNameConflict {
        name: String,
    },
    ImportContainsRepository,
    ImportTypeUnsupported,
    OriginalChangedDuringImport,
    ImportVerificationFailed,
    RestoreNameInvalid,
    RestoreParentRequired,
    RestoreParentUnavailable,
    RestoreIntoVault,
    RestoreConflict,
    RestoreCheckFailed {
        detail: String,
    },
    RestoreStageFailed {
        detail: String,
    },
    RestoreSaveFailed {
        detail: String,
    },
    UnsafeName,
    #[cfg(windows)]
    WindowsNameInvalid,
    InvalidTree,
    StorageMissing,
    InvalidHeader,
    IncompatibleFile,
    IncompleteChunk,
    InvalidFileLength,
    InvalidChunkLength,
    FileVerificationFailed,
    IncompleteFile,

    // focus_lock
    FocusLocked,

    // pdf_preview
    PdfBusy,
    PdfClosed,
    PdfFailed,
    #[cfg(not(target_os = "macos"))]
    PreviewUnavailable,

    // preview_formats
    EntryNotFound,
    PreviewTooLarge,
    PreviewUnsupported,
    VaultNotUnlocked,

    // repositories
    RepositorySwitchFailed,
    RepositoryUnavailable,
    RepositoryFolderRequired,
    RepositoryIsBackup,
    RepositoryMetadataInvalid,
    RepositoryIncomplete,
    RepositorySwitched,
    RecentsReadFailed,
    RecentRemoveFailed,
    TrashRepositoryUnsupported,
    TrashRepositoryUnconfirmed,
    TrashRepositoryInvalid,
    TrashRepositoryChanged,
    TrashRepositoryNotRecent,
    TrashRepositoryFailed,
    TrashRecentsUpdateFailed,
    RepositoryScanFailed,
    ScanRootUnreadable,
    ScanPermissionDenied,
    RecentsSaveFailed,

    // transfer
    TransferLocked,
    TransferCancelled,
    TransferCleanupFailed,
    OperationBusy,
    BackgroundTransferFailed,
    VaultLocked,

    // vault_auth
    PasswordTooShort,
    PasswordMismatch,
    RepositoryCreateFailed {
        detail: String,
    },
    RepositoryExists,
    VaultCreated,
    RecoveryExpired,
    VaultUnlocked,
    MetadataReadFailed,
    UnlockFailed {
        reason: Box<Message>,
    },
    UnlockSucceeded,
    NewPasswordTooShort,
    NewPasswordMismatch,
    RecoveryInvalid,
    PasswordReset,
    PasswordIncorrect,
    RepositoryChanged,
    PasswordUpdated,
    RecoveryRotationFailed,
    UnlockRequired,
    RandomUnavailable,
    SessionLocked,
    ViewRepositoryChanged,
    ViewSwitchFailed,
    PasswordRequired,
    LoginIncorrect,
    NonceLengthInvalid,
    CredentialsInvalid,
    DataKeyLengthInvalid,
    RecoveryGenerationFailed,

    // vault_backup
    ManifestTooLarge,
    BackupSourceUnreadable,
    BackupLink,
    BackupDataMissing,
    BackupDataInvalid,
    BackupIdInvalid,
    BackupDestinationUnavailable,
    BackupDestinationInsideVault,
    BackupLengthMismatch,
    BackupVerificationFailed,
    BackupPublishFailed {
        detail: String,
    },
    BackupUnavailable,
    BackupFolderRequired,
    ManifestInvalid,
    BackupVersionUnsupported,

    // vault_entries
    ImportRepositoryChanged,
    ImportViewChanged,
    ImportFailed {
        reason: Box<Message>,
    },
    BackgroundImportWarning,
    BackgroundImportCompleted,
    ImportMoved {
        count: usize,
        moved: usize,
    },
    ImportKept {
        count: usize,
    },
    ImportWarnings {
        count: usize,
        items: Vec<Message>,
    },
    ImportInterrupted,
    InvalidName,
    FolderNameRequired,
    DestinationOutsideView,
    DuplicateName,
    FolderCreated,
    RenameContextChanged,
    RenameFailed,
    NewNameRequired,
    NameChanged,
    Renamed,
    MoveConflict,
    Moved,
    MoveUnconfirmed,
    SelectionContextChanged,
    FolderChanged,
    InvalidSelection,
    SelectionChanged,
    DifferentDestinationRequired,
    MoveNameConflict {
        name: String,
    },
    EntriesMoved {
        count: usize,
    },
    MoveRepositoryChanged,
    MoveFailed,
    WrongView,
    EntryOutsideView,
    PrivateConflict,
    PublicConflict,
    FolderConfirmationRequired,
    FolderContentsChanged,
    FolderMadePrivate,
    FolderMadePublic,
    FileMadePrivate,
    FileMadePublic,
    ExportContextChanged,
    IndexUnavailable,
    BackgroundExportCompleted,
    ExportCompleted,
    ExportFailed,
    DeleteRepositoryChanged,
    DeleteUnconfirmed,
    DeleteSelectionChanged,
    DeleteEntryMissing,
    DeleteConfirmationChanged,
    EntriesDeleted {
        count: usize,
    },
    CleanupFailed {
        count: usize,
    },

    // vault_state
    PrivateViewEntered,
    PublicViewEntered,

    // vault_storage
    SavePathInvalid,
    SaveFailed {
        detail: String,
    },
    InvalidIndex,
    IndexAuthenticationFailed,
    InvalidIndexLength,

    // vault_tree
    TreeTooDeep,
    DestinationMissing,
    MoveCycle,

    // video_preview
    VideoUnavailable,
    VideoPreviewLimit,

    SystemError {
        detail: String,
    },
    SkippedOriginal {
        name: String,
        reason: Box<Message>,
    },
}

impl Message {
    pub(crate) fn system(error: impl std::fmt::Display) -> Self {
        Self::SystemError {
            detail: error.to_string(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, to_value};

    #[test]
    fn command_errors_and_events_use_the_same_message_shape() {
        assert_eq!(
            to_value(Message::TransferLocked).unwrap(),
            json!({"code":"transfer_locked"})
        );
        let failure = Message::ImportFailed {
            reason: Box::new(Message::ImportNameConflict {
                name: "sample {count}.txt".into(),
            }),
        };
        assert_eq!(
            to_value(failure).unwrap(),
            json!({"code":"import_failed","params":{"reason":{
                "code":"import_name_conflict","params":{"name":"sample {count}.txt"}
            }}})
        );
    }

    #[test]
    fn import_warnings_keep_literal_names_separate_from_the_reason() {
        let warning = Message::ImportWarnings {
            count: 4,
            items: vec![Message::SkippedOriginal {
                name: "folder_created".into(),
                reason: Box::new(Message::OriginalReplaced),
            }],
        };
        assert_eq!(
            to_value(warning).unwrap(),
            json!({"code":"import_warnings","params":{"count":4,"items":[{
                "code":"skipped_original","params":{"name":"folder_created","reason":{"code":"original_replaced"}}
            }]}})
        );
    }
}

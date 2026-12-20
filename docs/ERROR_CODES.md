# ZaoWu Error Codes

The source of truth is `packages/core/src/error-codes.ts`. This document explains
the stable user-facing error codes by area.

Expected JSON errors are validated by
`schemas/zaowu.command.error.schema.json`; its code enum must match the source
registry.

## AI

| Code                               | Meaning                                               |
| ---------------------------------- | ----------------------------------------------------- |
| `AI_INPUT_FILE_READ_FAILED`        | The file passed to `zw ai ask --file` failed.         |
| `AI_INPUT_STDIN_READ_FAILED`       | The stream failed or was invalid UTF-8 text.          |
| `AI_INPUT_STDIN_REQUIRED`          | `--stdin` received no nonempty text.                  |
| `AI_INPUT_TOO_LARGE`               | The AI input exceeds its size limit.                  |
| `AI_NETWORK_CONFIRMATION_REQUIRED` | A network provider call was not explicitly confirmed. |
| `AI_PROMPT_REQUIRED`               | No usable AI prompt or context was provided.          |
| `AI_PROVIDER_CONFIG_MISSING`       | Required provider environment config is absent.       |
| `AI_PROVIDER_NOT_FOUND`            | The requested AI provider is not registered.          |
| `AI_PROVIDER_REQUEST_FAILED`       | A provider network request failed.                    |
| `AI_PROVIDER_RESPONSE_INVALID`     | A provider response could not be parsed.              |

## CLI

| Code                      | Meaning                                                         |
| ------------------------- | --------------------------------------------------------------- |
| `COMMAND_HANDLER_MISSING` | A known command has no registered handler.                      |
| `ARGUMENT_UNEXPECTED`     | A fixed-arity command received excess targets.                  |
| `COMMAND_NOT_IMPLEMENTED` | A planned command is not runnable yet.                          |
| `OPERATION_PLAN_MISMATCH` | A confirmed operation did not match preview.                    |
| `OPTION_UNSUPPORTED`      | A command received an option it does not support.               |
| `OPTION_VALUE_INVALID`    | An option value is invalid, or a boolean flag received a value. |
| `OPTION_VALUE_REQUIRED`   | A value-bearing option was provided no value.                   |
| `TARGET_REQUIRED`         | A command target or second argument is absent.                  |
| `UNKNOWN_COMMAND`         | The root command is unknown.                                    |
| `UNKNOWN_DOMAIN_ACTION`   | The domain exists but the action is unknown.                    |
| `OUTPUT_WRITE_FAILED`     | Output delivery failed or JSON Lines capture exceeded 16 MiB.   |
| `INTERNAL_ERROR`          | An unexpected internal failure occurred.                        |

## Config

| Code                            | Meaning                                    |
| ------------------------------- | ------------------------------------------ |
| `CONFIG_ALREADY_EXISTS`         | `zw init --yes` would overwrite config.    |
| `CONFIG_FORMAT_UNSUPPORTED`     | The config file extension is unsupported.  |
| `CONFIG_KEY_UNSUPPORTED`        | The requested config key is not supported. |
| `CONFIG_NOT_FOUND`              | No supported project config file exists.   |
| `CONFIG_PARSE_FAILED`           | Config content could not be parsed.        |
| `CONFIG_SECRET_KEY_NOT_ALLOWED` | A secret-like key was rejected.            |
| `CONFIG_VALUE_INVALID`          | A config value failed validation.          |
| `CONFIG_VERSION_UNSUPPORTED`    | The config version is unsupported.         |
| `CONFIG_WRITE_FAILED`           | A config write failed.                     |

## Data

| Code                      | Meaning                                                       |
| ------------------------- | ------------------------------------------------------------- |
| `DATA_FORMAT_UNSUPPORTED` | The data file extension is unsupported.                       |
| `DATA_OUTPUT_CONFLICT`    | A data output path would overwrite input or an existing file. |
| `DATA_READ_FAILED`        | The supported data file could not be read.                    |
| `DATA_SHEET_NOT_FOUND`    | The requested XLSX sheet does not exist.                      |
| `DATA_WRITE_FAILED`       | Cleaned data could not be written.                            |

## Documents

| Code                               | Meaning                                                           |
| ---------------------------------- | ----------------------------------------------------------------- |
| `DOCUMENT_FORMAT_UNSUPPORTED`      | The document extension is unsupported.                            |
| `DOCUMENT_OUTPUT_CONFLICT`         | A document output path would overwrite input or an existing file. |
| `DOCUMENT_READ_FAILED`             | The supported document could not be read.                         |
| `DOCUMENT_SEARCH_KEYWORD_REQUIRED` | `zw doc search` received an empty keyword.                        |
| `DOCUMENT_WRITE_FAILED`            | A converted document could not be written.                        |

## Developer Workflows

| Code                                     | Meaning                                                                                                                                             |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GIT_COMMAND_FAILED`                     | A Git command failed.                                                                                                                               |
| `GIT_SYNC_DISCARD_CONFIRMATION_REQUIRED` | `zw dev sync --yes` would discard tracked changes, local commits, or obstructing untracked/ignored paths without the extra discard acknowledgement. |
| `NO_CHANGES_TO_REVIEW`                   | No staged or worktree changes were found.                                                                                                           |
| `NO_STAGED_CHANGES`                      | `zw dev commit` found no staged changes.                                                                                                            |

## Plugins

| Code                        | Meaning                                       |
| --------------------------- | --------------------------------------------- |
| `PLUGIN_ALREADY_INSTALLED`  | A plugin manifest already exists.             |
| `PLUGIN_ID_INVALID`         | A plugin id failed validation.                |
| `PLUGIN_NOT_INSTALLED`      | A confirmed plugin removal target is missing. |
| `PLUGIN_PATH_UNSAFE`        | The plugin directory is redirected by a link. |
| `PLUGIN_SOURCE_ID_MISMATCH` | Source manifest id differs from target.       |
| `PLUGIN_SOURCE_INVALID`     | A plugin source path or manifest failed.      |
| `PLUGIN_WRITE_FAILED`       | A plugin manifest could not be written.       |

## Teaching, Web, And Automation

| Code                          | Meaning                                     |
| ----------------------------- | ------------------------------------------- |
| `TEACH_INPUT_REQUIRED`        | A teaching topic or input is required.      |
| `WEB_FETCH_UNAVAILABLE`       | The runtime cannot perform web requests.    |
| `WEB_REQUEST_FAILED`          | A confirmed web request failed.             |
| `WEB_URL_INVALID`             | The target URL is invalid.                  |
| `WORKFLOW_FORMAT_UNSUPPORTED` | The workflow file extension is unsupported. |
| `WORKFLOW_PARSE_FAILED`       | A workflow file could not be parsed.        |
| `WORKFLOW_READ_FAILED`        | A workflow file could not be read.          |
| `WORKFLOW_STEP_FAILED`        | A workflow step execution failed.           |
| `WORKFLOW_SHELL_DANGEROUS`    | A dangerous command pattern was blocked.    |

## Input bounds and cancellation

| Code                        | Meaning                                                            |
| --------------------------- | ------------------------------------------------------------------ |
| `DOCUMENT_INPUT_TOO_LARGE`  | The document or extracted text exceeds the safety limit.           |
| `DOCUMENT_TEXT_UNAVAILABLE` | The PDF has no extractable text layer; OCR is required.            |
| `DATA_INPUT_TOO_LARGE`      | The input, table or worksheet label expansion exceeds its limit.   |
| `AI_REQUEST_CANCELLED`      | The caller cancelled the AI request; partial output is incomplete. |

## Metadata and teaching reads

| Code                      | Meaning                                                        |
| ------------------------- | -------------------------------------------------------------- |
| `PLUGIN_READ_FAILED`      | The plugin directory or a manifest could not be read.          |
| `TEACH_INPUT_READ_FAILED` | The selected teaching file could not be read.                  |
| `TEACH_INPUT_TOO_LARGE`   | The teaching file or literal topic exceeds the supported size. |

## Saved AI answers

| Code                     | Meaning                                                                       |
| ------------------------ | ----------------------------------------------------------------------------- |
| `AI_OUTPUT_CONFLICT`     | The answer target already exists; existing content is preserved.              |
| `AI_OUTPUT_WRITE_FAILED` | The answer directory or complete-file write failed; no automatic model retry. |

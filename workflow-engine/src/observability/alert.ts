interface AlertManagerConfig {
  onFailure?: (workflowId: string, executionId: string, error: string) => void;
}

export class AlertManager {
  private readonly onFailure: (workflowId: string, executionId: string, error: string) => void;

  constructor(config?: AlertManagerConfig) {
    this.onFailure =
      config?.onFailure ??
      ((workflowId: string, executionId: string, error: string) => {
        console.error(`[ALERT] Workflow ${workflowId}, Execution ${executionId} failed: ${error}`);
      });
  }

  notify(workflowId: string, executionId: string, error: string): void {
    console.error(`[ALERT] Workflow ${workflowId}, Execution ${executionId} failed: ${error}`);
    this.onFailure(workflowId, executionId, error);
  }
}

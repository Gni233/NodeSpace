/** The lifetime and destination of one quick capture. Text and IME stay in the dialog. */
type CapturePhase = { kind: 'editing' } | { kind: 'choosing'; choice?: symbol } | { kind: 'saving' };

export class IdeaCapture<P, A> {
  private phase: CapturePhase = { kind: 'editing' };
  constructor(readonly pane: P, readonly adapter: A, readonly scope: string | null, private destination: string | null) {}
  get file() { return this.destination; }
  get picking() { return this.phase.kind === 'choosing'; }
  matchesWorkspace(adapter: A, scope: string | null) { return this.adapter === adapter && this.scope === scope; }

  beginChoice(): boolean {
    if (this.phase.kind !== 'editing') return false;
    this.phase = { kind: 'choosing' };
    return true;
  }

  issueChoice(): symbol | undefined {
    if (this.phase.kind !== 'choosing') return;
    return this.phase.choice = Symbol();
  }

  isChoiceCurrent(choice: symbol): boolean {
    return this.phase.kind === 'choosing' && this.phase.choice === choice;
  }

  acceptChoice(choice: symbol, file: string): boolean {
    if (!this.isChoiceCurrent(choice)) return false;
    this.destination = file;
    this.phase = { kind: 'editing' };
    return true;
  }

  cancelChoice(): boolean {
    if (this.phase.kind !== 'choosing') return false;
    this.phase = { kind: 'editing' };
    return true;
  }

  beginSave(): boolean {
    if (this.phase.kind !== 'editing') return false;
    this.phase = { kind: 'saving' };
    return true;
  }

  finishSave(): void {
    if (this.phase.kind === 'saving') this.phase = { kind: 'editing' };
  }
}

# Working as a pair in Git

We work on the project together. Git credits this with a **`Co-authored-by`** line at the end of the commit message. GitHub shows both people on that commit, and `git log` keeps the line, so the history says who worked on what.

## One-time setup (each person, on their own computer)

```bash
git config user.name  "Your Name"          # as in the report
git config user.email "your-msa-email"     # the email used on your GitHub account
git config commit.template .gitmessage-amr          # Amr's computer
git config commit.template .gitmessage-abdelhamed   # Abdelhamed's computer
```

The template opens when you run `git commit` (without `-m`) and already contains the other person's `Co-authored-by` line.

## Rules we follow

1. **Commit from your own computer under your own name.** The *author* is the person who commits; the `Co-authored-by` line credits the partner.
2. **Keep the line only when we really worked on that change together.** Delete it when one person worked alone. History must stay true.
3. **Never rewrite published history** (no `rebase`, `commit --amend` or `push --force` after pushing). Mistakes are fixed with a new commit.
4. Small, meaningful commits: one idea per commit, a subject that says what changed.
5. Run `npm test` before each commit and mention evidence changes in the message.

## Example

```
Add booking history table

Records who changed a status and when, to close the open evidence gap in D2.

Co-authored-by: Abdelhamed Mohamed <248233@msa.edu.eg>
```

## If only one of us has a GitHub account

Commits do not need a GitHub account. A person without an account sets `user.name` and `user.email` locally and commits as usual, then pushes through the shared repository (clone on one computer, or send a patch with `git format-patch` and apply it with `git am`, which keeps the author). On GitHub the commit shows the name but links to a profile only if the email belongs to an account. To give a teammate push access, add them as a collaborator (they need a free account).

## Note about the first commits

The first commits were made from one computer during joint work and carry one author. They are left as they are on purpose: only commits from now on carry the `Co-authored-by` line.

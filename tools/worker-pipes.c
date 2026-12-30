// The macOS main executable owns both ends of the Chromium control pipe.
// No listener, filesystem socket, externally supplied FD or network port.
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#define MARKER "ISORA_INTERNAL_WORKERS"
#ifndef ISORA_TEST_LAUNCH
extern int ElectronMain(int argc, char **argv);
#endif

static void close_pair(int *pair) {
  for (int i = 0; i < 2; i++) {
    if (pair[i] >= 0) close(pair[i]);
    pair[i] = -1;
  }
}

static int unused(int fd) {
  return fcntl(fd, F_GETFD) == -1 && errno == EBADF;
}

static int prepare(void) {
  // Chromium reserves 3 for input and 4 for output. Do not displace an
  // inherited descriptor from a nonstandard launcher or a test harness.
  if (!unused(3) || !unused(4)) return 0;
  int incoming[2] = {-1, -1}, outgoing[2] = {-1, -1};
  int writer = -1;
  if (pipe(incoming) != 0 || pipe(outgoing) != 0) goto fail;
  if (incoming[0] != 3 || incoming[1] != 4) goto fail;
  writer = dup(incoming[1]);
  if (writer == -1 || dup2(outgoing[1], 4) == -1) goto fail;
  close(outgoing[1]);
  outgoing[1] = -1;

  int fds[] = {3, 4, outgoing[0], writer};
#ifndef ISORA_TEST_LAUNCH
  // These descriptors belong only to the browser process. The separate QA
  // launcher passes its ends through one exec to a stock development runtime.
  for (int i = 0; i < 4; ++i)
    if (fcntl(fds[i], F_SETFD, FD_CLOEXEC) == -1) goto fail;
#else
  (void)fds;
#endif
  char value[80];
  snprintf(value, sizeof(value), "%d:%d:%d", (int)getpid(), outgoing[0], writer);
  if (setenv(MARKER, value, 1) == 0) return 1;
fail:
  close_pair(incoming);
  close_pair(outgoing);
  if (writer != -1) close(writer);
  return 0;
}

int main(int argc, char **argv) {
  unsetenv(MARKER);
  // A macOS GUI launch is allowed to have closed standard descriptors.
  for (int i = 0; i < 3; ++i)
    if (unused(i) && open("/dev/null", O_RDWR) != i) return 1;
  int normal = 1;
  for (int i = 1; i < argc; ++i)
    if (!strncmp(argv[i], "--type=", 7) ||
        !strncmp(argv[i], "--remote-debugging-", 19)) normal = 0;
  if (normal) prepare();

#ifdef ISORA_TEST_LAUNCH
  if (argc < 2) return 2;
  execv(argv[1], argv + 1);
  perror("Electron");
  return 1;
#else
  // Renderer, GPU, plugin and utility helpers retain Electron's original
  // executables and sandbox startup. Only the macOS app enters here.
  return ElectronMain(argc, argv);
#endif
}

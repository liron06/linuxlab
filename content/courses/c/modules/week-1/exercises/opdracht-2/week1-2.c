#include <stdio.h>

void print_function(void) {
    int i;
    for (i = 0; i < 10; i++) {
        for (i = 0; i < 9; i++) putchar('*');
        for (i = 0; i < 9; i++) putchar('-');
        putchar('\n');
    }
}

int main(void) {
    print_function();
    return 0;
}

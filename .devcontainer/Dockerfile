# Use Ubuntu as the base image
FROM ubuntu:20.04

# Set environment variables
ENV DEBIAN_FRONTEND=noninteractive

# Install system dependencies
RUN apt-get update && apt-get install -y \
    curl \
    build-essential \
    libssl-dev \
    pkg-config \
    git \
    sudo \
    zsh \
    vim \
    && rm -rf /var/lib/apt/lists/*

# Install Rust
RUN curl https://sh.rustup.rs -sSf | sh -s -- -y
ENV PATH="/root/.cargo/bin:${PATH}"

# Install Solana CLI
RUN sh -c "$(curl -sSfL https://release.solana.com/v1.14.8/install)" \
    && echo 'export PATH="/root/.local/share/solana/install/active_release/bin:$PATH"' >> /etc/profile

# Install Anchor CLI
RUN cargo install --git https://github.com/coral-xyz/anchor --tag v0.30.1 anchor-cli --locked

# Set the default shell to zsh
SHELL ["/bin/zsh", "-c"]

# Create a user for development
RUN useradd -ms /bin/zsh devuser && echo "devuser:devuser" | chpasswd && adduser devuser sudo

# Switch to the new user
USER devuser
WORKDIR /home/devuser

# Copy project files
COPY . .

# Install project dependencies
RUN anchor build

# Expose the necessary ports
EXPOSE 8899 8900

# Start the Solana test validator
CMD ["solana-test-validator"]